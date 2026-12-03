import { Hono } from 'hono';
import type { AppVariables, Env } from '../types';

export const trackRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

trackRoutes.get('/:token', async (c) => {
  const token = c.req.param('token');
  if (!token || token.length < 16) {
    return c.json({ error: 'Invalid tracking token' }, 400);
  }

  const row = await c.env.DB.prepare(
    `SELECT
       dt.order_id,
       dt.tracking_token,
       dt.current_lat,
       dt.current_lng,
       dt.last_ping_at,
       dt.gps_locked,
       dt.delivered_at,
       dt.expires_at,
       o.order_number,
       o.category_mode,
       o.status,
       o.pincode,
       o.total_paise,
       o.created_at,
       r.full_name AS rider_name,
       r.phone_e164 AS rider_phone,
       r.hub_name AS rider_hub,
       r.vehicle_type AS rider_vehicle
     FROM delivery_tracking dt
     JOIN orders o ON o.id = dt.order_id
     LEFT JOIN riders r ON r.id = COALESCE(dt.rider_id, o.rider_id)
     WHERE dt.tracking_token = ?`
  )
    .bind(token)
    .first<{
      order_id: number;
      tracking_token: string;
      current_lat: number | null;
      current_lng: number | null;
      last_ping_at: string | null;
      gps_locked: number;
      delivered_at: string | null;
      expires_at: string | null;
      order_number: string;
      category_mode: string;
      status: string;
      pincode: string;
      total_paise: number;
      created_at: string;
      rider_name: string | null;
      rider_phone: string | null;
      rider_hub: string | null;
      rider_vehicle: string | null;
    }>();

  if (!row) {
    return c.json({ error: 'Tracking link not found' }, 404);
  }

  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    return c.json(
      {
        expired: true,
        message: 'Order Link Expired - Log in to view history'
      },
      410
    );
  }

  const isDelivered = row.gps_locked === 1 || row.status === 'delivered';
  const isActiveTrip = !isDelivered && (row.status === 'accepted' || row.status === 'out_for_delivery');

  return c.json({
    order_number: row.order_number,
    category_mode: row.category_mode,
    status: row.status,
    pincode: row.pincode,
    total_paise: row.total_paise,
    gps_locked: row.gps_locked === 1,
    delivered_at: row.delivered_at,
    expires_at: row.expires_at,
    current_lat: isActiveTrip ? row.current_lat : null,
    current_lng: isActiveTrip ? row.current_lng : null,
    last_ping_at: isActiveTrip ? row.last_ping_at : null,
    rider: row.rider_name
      ? {
          name: row.rider_name,
          phone: row.rider_phone,
          hub: row.rider_hub,
          vehicle: row.rider_vehicle
        }
      : null
  });
});
