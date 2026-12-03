import { Hono } from 'hono';
import { constantTimeEqual, sha256Hex } from '../lib/crypto';
import { requireRider } from '../lib/session';
import { sendOrderDeliveredWhatsApp } from '../lib/whatsapp';
import type { AppVariables, Env } from '../types';

export const riderRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

riderRoutes.use('*', requireRider);

async function getRiderForUser(db: D1Database, userId: number) {
  return db
    .prepare(`SELECT * FROM riders WHERE user_id = ?`)
    .bind(userId)
    .first<{
      id: number;
      user_id: number;
      full_name: string;
      phone_e164: string;
      hub_name: string;
      zone_id: number | null;
      approval_status: 'pending' | 'approved' | 'suspended';
      is_on_duty: number;
    }>();
}

riderRoutes.post('/duty', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderForUser(c.env.DB, user.id);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);
  if (rider.approval_status !== 'approved') {
    return c.json({ error: `Rider account is '${rider.approval_status}' and cannot go on duty` }, 403);
  }

  const body = await c.req.json<{ is_on_duty?: boolean | number }>().catch(() => ({} as { is_on_duty?: boolean | number }));
  const nextDuty = body.is_on_duty === true || body.is_on_duty === 1 ? 1 : 0;

  await c.env.DB.prepare(`UPDATE riders SET is_on_duty = ? WHERE id = ?`)
    .bind(nextDuty, rider.id)
    .run();

  return c.json({ ok: true, rider_id: rider.id, is_on_duty: nextDuty === 1 });
});

riderRoutes.get('/orders', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderForUser(c.env.DB, user.id);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);

  const { results } = await c.env.DB.prepare(
    `SELECT o.*, dt.tracking_token, dt.gps_locked, dt.delivered_at
     FROM orders o
     LEFT JOIN delivery_tracking dt ON dt.order_id = o.id
     WHERE o.rider_id = ?
     ORDER BY o.id DESC LIMIT 50`
  )
    .bind(rider.id)
    .all();

  return c.json({
    rider_id: rider.id,
    approval_status: rider.approval_status,
    is_on_duty: rider.is_on_duty === 1,
    orders: results
  });
});

riderRoutes.post('/orders/:orderNumber/accept', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderForUser(c.env.DB, user.id);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);
  if (rider.approval_status !== 'approved') {
    return c.json({ error: `Rider account is '${rider.approval_status}' and cannot accept orders` }, 403);
  }
  if (rider.is_on_duty !== 1) {
    return c.json({ error: 'Rider must be on duty to accept an order' }, 403);
  }

  const orderNumber = c.req.param('orderNumber');
  const order = await c.env.DB.prepare(
    `SELECT id, status FROM orders WHERE order_number = ? AND rider_id = ?`
  )
    .bind(orderNumber, rider.id)
    .first<{ id: number; status: string }>();

  if (!order) return c.json({ error: 'Assigned order not found' }, 404);
  if (order.status !== 'assigned' && order.status !== 'accepted') {
    return c.json({ error: `Cannot accept order in status '${order.status}'` }, 400);
  }

  const body = await c.req.json<{ status?: 'accepted' | 'out_for_delivery' }>().catch(() => ({} as { status?: 'accepted' | 'out_for_delivery' }));
  const nextStatus = body.status === 'out_for_delivery' ? 'out_for_delivery' : 'accepted';

  await c.env.DB.prepare(
    `UPDATE orders SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
  )
    .bind(nextStatus, order.id)
    .run();

  await c.env.DB.prepare(
    `UPDATE delivery_tracking SET rider_id = ? WHERE order_id = ?`
  )
    .bind(rider.id, order.id)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO order_events (order_id, event_type, actor_type, actor_id, payload_json)
     VALUES (?, ?, 'rider', ?, ?)`
  )
    .bind(order.id, `rider_${nextStatus}`, String(rider.id), JSON.stringify({ status: nextStatus }))
    .run();

  return c.json({ ok: true, order_number: orderNumber, status: nextStatus });
});

riderRoutes.post('/location', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderForUser(c.env.DB, user.id);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);

  if (rider.approval_status !== 'approved') {
    return c.json({ error: `GPS streaming rejected: rider is '${rider.approval_status}'` }, 403);
  }
  if (rider.is_on_duty !== 1) {
    return c.json({ error: 'GPS streaming rejected: rider is off duty' }, 403);
  }

  const body = await c.req.json<{
    order_number?: string;
    lat?: number;
    lng?: number;
  }>().catch(() => ({} as { order_number?: string; lat?: number; lng?: number }));

  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!body.order_number || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return c.json({ error: 'order_number, lat, and lng are required' }, 400);
  }

  const trip = await c.env.DB.prepare(
    `SELECT o.id AS order_id, o.status, dt.gps_locked
     FROM orders o
     JOIN delivery_tracking dt ON dt.order_id = o.id
     WHERE o.order_number = ? AND o.rider_id = ?`
  )
    .bind(body.order_number, rider.id)
    .first<{ order_id: number; status: string; gps_locked: number }>();

  if (!trip) {
    return c.json({ error: 'GPS streaming rejected: order not assigned to this rider' }, 403);
  }

  if (trip.gps_locked === 1 || (trip.status !== 'accepted' && trip.status !== 'out_for_delivery')) {
    return c.json({ error: 'GPS streaming rejected: trip is not active or GPS is locked' }, 403);
  }

  const nowIso = new Date().toISOString();
  await Promise.all([
    c.env.DB.prepare(
      `UPDATE riders SET last_lat = ?, last_lng = ?, last_location_at = ? WHERE id = ?`
    )
      .bind(lat, lng, nowIso, rider.id)
      .run(),
    c.env.DB.prepare(
      `UPDATE delivery_tracking SET current_lat = ?, current_lng = ?, last_ping_at = ? WHERE order_id = ? AND gps_locked = 0`
    )
      .bind(lat, lng, nowIso, trip.order_id)
      .run()
  ]);

  return c.json({ ok: true, order_number: body.order_number, last_ping_at: nowIso });
});

riderRoutes.post('/orders/:orderNumber/verify-handover', async (c) => {
  const user = c.get('user')!;
  const rider = await getRiderForUser(c.env.DB, user.id);
  if (!rider) return c.json({ error: 'Rider profile not found' }, 404);

  const orderNumber = c.req.param('orderNumber');
  const body = await c.req.json<{ otp?: string }>().catch(() => ({} as { otp?: string }));
  const otp = (body.otp || '').trim();
  if (!/^\d{4}$/.test(otp)) {
    return c.json({ error: '4-digit doorstep OTP is required' }, 400);
  }

  const trip = await c.env.DB.prepare(
    `SELECT o.id AS order_id, o.user_id, o.status, u.phone_e164, dt.otp_hash, dt.gps_locked
     FROM orders o
     JOIN users u ON u.id = o.user_id
     JOIN delivery_tracking dt ON dt.order_id = o.id
     WHERE o.order_number = ? AND o.rider_id = ?`
  )
    .bind(orderNumber, rider.id)
    .first<{ order_id: number; user_id: number; status: string; phone_e164: string; otp_hash: string; gps_locked: number }>();

  if (!trip) return c.json({ error: 'Assigned order not found' }, 404);
  if (trip.status === 'delivered' || trip.gps_locked === 1) {
    return c.json({ error: 'Order already delivered and locked' }, 400);
  }

  const submittedHash = await sha256Hex(`${orderNumber}:${otp}:${c.env.SESSION_SECRET || 'nb-default'}`);
  if (!constantTimeEqual(submittedHash, trip.otp_hash)) {
    return c.json({ error: 'Invalid 4-digit doorstep handover OTP' }, 400);
  }

  const deliveredAt = new Date().toISOString();
  await Promise.all([
    c.env.DB.prepare(
      `UPDATE orders SET status = 'delivered', updated_at = ? WHERE id = ?`
    )
      .bind(deliveredAt, trip.order_id)
      .run(),
    c.env.DB.prepare(
      `UPDATE delivery_tracking
       SET otp_verified_at = ?,
           gps_locked = 1,
           current_lat = NULL,
           current_lng = NULL,
           delivered_at = ?,
           expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+24 hours')
       WHERE order_id = ?`
    )
      .bind(deliveredAt, deliveredAt, trip.order_id)
      .run(),
    c.env.DB.prepare(
      `INSERT INTO order_events (order_id, event_type, actor_type, actor_id, payload_json)
       VALUES (?, 'order_delivered', 'rider', ?, ?)`
    )
      .bind(trip.order_id, String(rider.id), JSON.stringify({ delivered_at: deliveredAt, gps_locked: true }))
      .run()
  ]);

  await sendOrderDeliveredWhatsApp(c.env, c.env.DB, {
    userId: trip.user_id,
    phoneE164: trip.phone_e164,
    orderNumber
  });

  return c.json({
    ok: true,
    order_number: orderNumber,
    status: 'delivered',
    gps_locked: true,
    delivered_at: deliveredAt
  });
});
