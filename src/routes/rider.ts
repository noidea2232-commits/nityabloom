import { Hono } from 'hono';
import { constantTimeEqual } from '../lib/crypto';
import { requireRider } from '../lib/session';
import { sendOrderDeliveredWhatsApp } from '../lib/whatsapp';
import type { AppVariables, Env } from '../types';

export const riderRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// Optional Rider APK integration key check (enforced whenever RIDER_APP_KEY secret is configured)
riderRoutes.use('*', async (c, next) => {
  const expectedKey = c.env.RIDER_APP_KEY || '';
  if (expectedKey) {
    const provided = (c.req.header('x-rider-app-key') || c.req.header('x-api-key') || '').trim();
    if (!provided || !constantTimeEqual(provided, expectedKey)) {
      return c.json({ error: 'Invalid or missing Rider APK key' }, 401);
    }
  }
  await next();
});

riderRoutes.use('*', requireRider);

async function getRiderByPhone(db: D1Database, phone: string) {
  return db
    .prepare(`SELECT * FROM riders WHERE phone = ?`)
    .bind(phone)
    .first<{
      id: string;
      name: string;
      phone: string;
      hub_name: string;
      duty_status: string;
    }>();
}

riderRoutes.get('/orders', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderByPhone(c.env.DB, user.phone);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);

  const statusFilter = c.req.query('status');
  let sql = `SELECT o.id, o.portal, o.address_text, o.customer_lat, o.customer_lng,
                    o.zone_label, o.slot_label, o.items_json, o.items_summary,
                    o.total_paise, o.payment_status, o.rider_id, o.rider_name,
                    o.rider_lat, o.rider_lng, o.eta_minutes, o.otp_status,
                    o.status_badge, o.date_iso, o.created_at,
                    u.name AS customer_name, u.phone AS customer_phone
             FROM orders o
             JOIN users u ON u.id = o.user_id
             WHERE o.rider_id = ?`;
  const binds: unknown[] = [rider.id];
  if (statusFilter === 'assigned') {
    sql += ` AND o.status_badge != 'Delivered' AND o.status_badge != 'Cancelled'`;
  }
  sql += ` ORDER BY o.created_at DESC LIMIT 50`;

  const { results } = await c.env.DB.prepare(sql).bind(...binds).all();
  // Note: delivery_otp is strictly omitted from SELECT
  return c.json({
    rider: {
      id: rider.id,
      name: rider.name,
      hub_name: rider.hub_name,
      duty_status: rider.duty_status
    },
    orders: results
  });
});

riderRoutes.post('/duty', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderByPhone(c.env.DB, user.phone);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);

  const body = await c.req.json<{ duty_status?: string; is_on_duty?: boolean }>().catch(() => ({} as { duty_status?: string; is_on_duty?: boolean }));
  const nextDuty = body.duty_status === 'on' || body.is_on_duty === true ? 'on' : 'off';

  await c.env.DB.prepare(`UPDATE riders SET duty_status = ? WHERE id = ?`).bind(nextDuty, rider.id).run();
  return c.json({ ok: true, rider_id: rider.id, duty_status: nextDuty });
});

riderRoutes.post('/orders/:orderId/accept', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderByPhone(c.env.DB, user.phone);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);
  if (rider.duty_status !== 'on') {
    return c.json({ error: 'Rider must be on duty to accept orders' }, 403);
  }

  const orderId = c.req.param('orderId');
  const order = await c.env.DB.prepare(`SELECT id, status_badge FROM orders WHERE id = ? AND rider_id = ?`)
    .bind(orderId, rider.id)
    .first<{ id: string; status_badge: string }>();

  if (!order) return c.json({ error: 'Assigned order not found' }, 404);

  await c.env.DB.prepare(`UPDATE orders SET status_badge = 'Out for delivery' WHERE id = ?`).bind(orderId).run();

  const stub = c.env.ORDER_TRACKING.get(c.env.ORDER_TRACKING.idFromName(orderId));
  await stub.fetch('https://do.internal/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, status_badge: 'Out for delivery' })
  });

  return c.json({ ok: true, orderId, status_badge: 'Out for delivery' });
});

riderRoutes.post('/orders/:orderId/location', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderByPhone(c.env.DB, user.phone);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);
  if (rider.duty_status !== 'on') {
    return c.json({ error: 'GPS rejected: rider is off duty' }, 403);
  }

  const orderId = c.req.param('orderId');
  const body = await c.req
    .json<{ lat?: number; lng?: number; heading?: number; speed?: number }>()
    .catch(() => ({} as { lat?: number; lng?: number; heading?: number; speed?: number }));

  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return c.json({ error: 'Valid lat [-90..90] and lng [-180..180] are required' }, 400);
  }

  const order = await c.env.DB.prepare(
    `SELECT id, status_badge, customer_lat, customer_lng FROM orders WHERE id = ? AND rider_id = ?`
  )
    .bind(orderId, rider.id)
    .first<{ id: string; status_badge: string; customer_lat: number | null; customer_lng: number | null }>();

  if (!order) return c.json({ error: 'Order not assigned to this rider' }, 403);
  if (order.status_badge === 'Delivered' || order.status_badge === 'Cancelled') {
    return c.json({ error: 'GPS rejected: order is already completed' }, 403);
  }

  const stub = c.env.ORDER_TRACKING.get(c.env.ORDER_TRACKING.idFromName(orderId));
  const doRes = await stub.fetch('https://do.internal/location', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderId,
      lat,
      lng,
      heading: body.heading ?? null,
      speed: body.speed ?? null,
      customerLat: order.customer_lat,
      customerLng: order.customer_lng
    })
  });
  const doData = (await doRes.json()) as { telemetry?: { etaMin?: number } };
  const nowIso = new Date().toISOString();

  await Promise.all([
    c.env.DB.prepare(`UPDATE orders SET rider_lat = ?, rider_lng = ?, eta_minutes = ? WHERE id = ?`)
      .bind(lat, lng, doData.telemetry?.etaMin ?? 10, orderId)
      .run(),
    c.env.DB.prepare(`UPDATE riders SET last_lat = ?, last_lng = ?, last_seen_at = ? WHERE id = ?`)
      .bind(lat, lng, nowIso, rider.id)
      .run()
  ]);

  return c.json({ ok: true, telemetry: doData.telemetry });
});

riderRoutes.post('/orders/:orderId/verify-otp', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderByPhone(c.env.DB, user.phone);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);

  const orderId = c.req.param('orderId');
  const body = await c.req.json<{ otp?: string; enteredOtp?: string }>().catch(() => ({} as { otp?: string; enteredOtp?: string }));
  const entered = String(body.enteredOtp || body.otp || '').trim();
  if (!/^\d{4}$/.test(entered)) {
    return c.json({ error: '4-digit delivery OTP is required' }, 400);
  }

  const order = await c.env.DB.prepare(
    `SELECT o.id, o.delivery_otp, o.otp_attempts, o.status_badge, u.phone AS customer_phone
     FROM orders o
     JOIN users u ON u.id = o.user_id
     WHERE o.id = ? AND o.rider_id = ?`
  )
    .bind(orderId, rider.id)
    .first<{ id: string; delivery_otp: string | null; otp_attempts: number; status_badge: string; customer_phone: string }>();

  if (!order) return c.json({ error: 'Assigned order not found' }, 404);
  if (order.status_badge === 'Delivered') {
    return c.json({ error: 'Order already delivered' }, 400);
  }
  if ((order.otp_attempts || 0) >= 5) {
    return c.json({ error: 'Maximum OTP attempts exceeded' }, 429);
  }

  if (entered !== order.delivery_otp) {
    await c.env.DB.prepare(`UPDATE orders SET otp_attempts = COALESCE(otp_attempts, 0) + 1 WHERE id = ?`)
      .bind(orderId)
      .run();
    return c.json({ error: 'Invalid delivery OTP' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE orders
     SET otp_status = 'Verified',
         status_badge = 'Delivered',
         rider_lat = NULL,
         rider_lng = NULL,
         eta_minutes = 0
     WHERE id = ?`
  )
    .bind(orderId)
    .run();

  const stub = c.env.ORDER_TRACKING.get(c.env.ORDER_TRACKING.idFromName(orderId));
  await stub.fetch('https://do.internal/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, status_badge: 'Delivered', otp_status: 'Verified', closeSockets: true })
  });

  await sendOrderDeliveredWhatsApp(c.env, { phone: order.customer_phone, orderId });

  return c.json({ ok: true, orderId, status_badge: 'Delivered', otp_status: 'Verified' });
});
