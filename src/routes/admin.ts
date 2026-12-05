import { Hono } from 'hono';
import { requireAdmin } from '../lib/session';
import { sendQuotationReadyWhatsApp } from '../lib/whatsapp';
import type { AppVariables, Env } from '../types';
import { buildPortalCatalog } from './catalog';

export const adminRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

adminRoutes.use('*', requireAdmin);

adminRoutes.get('/orders', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT o.id, o.user_id, o.portal, o.address_text, o.customer_lat, o.customer_lng,
            o.zone_label, o.slot_label, o.items_json, o.items_summary, o.total_paise,
            o.payment_status, o.payment_txn_id, o.rider_id, o.rider_name,
            o.rider_lat, o.rider_lng, o.eta_minutes, o.otp_status,
            o.status_badge, o.date_iso, o.created_at,
            u.name AS customer_name, u.phone AS customer_phone
     FROM orders o
     LEFT JOIN users u ON u.id = o.user_id
     ORDER BY o.created_at DESC LIMIT 100`
  ).all();
  // delivery_otp is masked from Admin view
  return c.json({ orders: results });
});

adminRoutes.post('/orders/:orderId/assign-rider', async (c) => {
  const orderId = c.req.param('orderId');
  const body = await c.req
    .json<{ riderId?: string; riderName?: string }>()
    .catch(() => ({} as { riderId?: string; riderName?: string }));

  const rider = body.riderId
    ? await c.env.DB.prepare(`SELECT id, name FROM riders WHERE id = ?`).bind(body.riderId).first<{ id: string; name: string }>()
    : await c.env.DB.prepare(`SELECT id, name FROM riders WHERE name = ?`).bind(body.riderName || '').first<{ id: string; name: string }>();

  if (!rider) return c.json({ error: 'Rider not found' }, 404);

  const order = await c.env.DB.prepare(`SELECT id FROM orders WHERE id = ?`).bind(orderId).first<{ id: string }>();
  if (!order) return c.json({ error: 'Order not found' }, 404);

  await c.env.DB.prepare(
    `UPDATE orders SET rider_id = ?, rider_name = ?, status_badge = 'Out for delivery' WHERE id = ?`
  )
    .bind(rider.id, rider.name, orderId)
    .run();

  const stub = c.env.ORDER_TRACKING.get(c.env.ORDER_TRACKING.idFromName(orderId));
  await stub.fetch('https://do.internal/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, status_badge: 'Out for delivery' })
  });

  return c.json({ ok: true, orderId, rider_id: rider.id, rider_name: rider.name, status_badge: 'Out for delivery' });
});

const ALLOWED_ORDER_STATUSES = new Set([
  'Awaiting payment',
  'Order confirmed',
  'Scheduled',
  'Awaiting confirmation',
  'Out for delivery',
  'Delivered',
  'Cancelled',
  'Payment failed'
]);

adminRoutes.post('/orders/:orderId/status', async (c) => {
  const orderId = c.req.param('orderId');
  const body = await c.req.json<{ status_badge?: string }>().catch(() => ({} as { status_badge?: string }));
  const nextStatus = body.status_badge;
  if (!nextStatus || !ALLOWED_ORDER_STATUSES.has(nextStatus)) {
    return c.json({ error: 'Invalid status_badge' }, 400);
  }

  const order = await c.env.DB.prepare(`SELECT id, payment_status, status_badge FROM orders WHERE id = ?`)
    .bind(orderId)
    .first<{ id: string; payment_status: string; status_badge: string }>();
  if (!order) return c.json({ error: 'Order not found' }, 404);
  if (order.status_badge === 'Delivered' && nextStatus !== 'Delivered') {
    return c.json({ error: 'Cannot revert a Delivered order' }, 400);
  }

  const nextPayment = nextStatus === 'Cancelled' && order.payment_status === 'Paid' ? 'Refunded' : order.payment_status;
  await c.env.DB.prepare(`UPDATE orders SET status_badge = ?, payment_status = ? WHERE id = ?`)
    .bind(nextStatus, nextPayment, orderId)
    .run();

  return c.json({ ok: true, orderId, status_badge: nextStatus, payment_status: nextPayment });
});

adminRoutes.get('/catalog', async (c) => {
  const [home, hotel, custom] = await Promise.all([
    buildPortalCatalog(c.env.DB, 'home'),
    buildPortalCatalog(c.env.DB, 'hotel'),
    buildPortalCatalog(c.env.DB, 'custom')
  ]);
  return c.json({ home, hotel, custom });
});

adminRoutes.post('/catalog/publish', async (c) => {
  const body = await c.req
    .json<{
      portal?: string;
      items?: Array<{
        id?: string;
        clientId?: string;
        name: string;
        category: string;
        img?: string;
        desc?: string;
        stock?: string;
        vis?: string;
        packs?: Array<{ label: string; packKey?: string; price: number; perKg?: number; default?: boolean }>;
      }>;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const portal = String(body.portal || 'home');
  if (!['home', 'hotel', 'custom'].includes(portal)) {
    return c.json({ error: 'Invalid portal' }, 400);
  }

  const items = Array.isArray(body.items) ? body.items : [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const prodId = it.clientId || it.id || `${portal}:item-${i + 1}`;
    await c.env.DB.prepare(
      `INSERT INTO products (id, portal, category, name, description, image_url, stock_status, visibility, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         category = excluded.category,
         name = excluded.name,
         description = excluded.description,
         image_url = excluded.image_url,
         stock_status = excluded.stock_status,
         visibility = excluded.visibility,
         sort_order = excluded.sort_order`
    )
      .bind(
        prodId,
        portal,
        it.category || 'Flowers',
        it.name,
        it.desc || '',
        it.img || '../../images/prod_marigold.jpg',
        it.stock === 'out' ? 'out' : 'in',
        it.vis === 'hidden' ? 'hidden' : 'visible',
        i + 1
      )
      .run();

    if (Array.isArray(it.packs) && it.packs.length) {
      await c.env.DB.prepare(`DELETE FROM product_packs WHERE product_id = ?`).bind(prodId).run();
      for (let j = 0; j < it.packs.length; j++) {
        const pk = it.packs[j];
        const packId = `pk-${prodId.replace(/[^a-zA-Z0-9]/g, '-')}-${j}`;
        await c.env.DB.prepare(
          `INSERT INTO product_packs (id, product_id, label, pack_key, price_paise, per_kg_paise, is_default)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            packId,
            prodId,
            pk.label,
            pk.packKey || pk.label,
            Math.round((Number(pk.price) || 0) * 100),
            pk.perKg ? Math.round(Number(pk.perKg) * 100) : null,
            pk.default || j === 0 ? 1 : 0
          )
          .run();
      }
    }
  }

  await c.env.SESSIONS.delete(`catalog:${portal}`);
  return c.json({ ok: true, portal, count: items.length });
});

adminRoutes.post('/upload', async (c) => {
  const body = await c.req.json<{ url?: string; filename?: string }>().catch(() => ({} as { url?: string; filename?: string }));
  // R2 is deferred on this account; accept image URL / data URL gracefully
  return c.json({
    ok: true,
    url: body.url || '../../images/prod_marigold.jpg',
    storage: 'inline-fallback'
  });
});

adminRoutes.post('/pricing/publish', async (c) => {
  const body = await c.req
    .json<{
      portal?: string;
      rates?: Array<{ clientId?: string; packMatch?: string; today: number }>;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const portal = String(body.portal || 'home');
  const rates = Array.isArray(body.rates) ? body.rates : [];
  let updated = 0;

  for (const r of rates) {
    if (!r.clientId) continue;
    const newPaise = Math.round((Number(r.today) || 0) * 100);
    if (r.packMatch) {
      const res = await c.env.DB.prepare(
        `UPDATE product_packs SET price_paise = ? WHERE product_id = ? AND LOWER(label) LIKE ?`
      )
        .bind(newPaise, r.clientId, `%${r.packMatch.toLowerCase()}%`)
        .run();
      updated += res.meta.changes || 0;
    } else {
      const res = await c.env.DB.prepare(`UPDATE product_packs SET price_paise = ? WHERE product_id = ? AND is_default = 1`)
        .bind(newPaise, r.clientId)
        .run();
      updated += res.meta.changes || 0;
    }
  }

  await c.env.SESSIONS.delete(`catalog:${portal}`);
  return c.json({ ok: true, portal, updated });
});

adminRoutes.post('/zones', async (c) => {
  const body = await c.req
    .json<{
      id?: string;
      portal?: string;
      name: string;
      areas: string;
      fee: number;
      adj?: number;
      hub_lat?: number;
      hub_lng?: number;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const id = String(body.id || `z-${Date.now()}`);
  const portal = String(body.portal || 'home');
  await c.env.DB.prepare(
    `INSERT INTO delivery_zones (id, portal, name, areas, fee_paise, hub_lat, hub_lng, rate_adjustment_pct)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       areas = excluded.areas,
       fee_paise = excluded.fee_paise,
       rate_adjustment_pct = excluded.rate_adjustment_pct`
  )
    .bind(
      id,
      portal,
      String(body.name || 'Zone'),
      String(body.areas || 'Bengaluru'),
      Math.round((Number(body.fee) || 0) * 100),
      Number(body.hub_lat) || 12.9718,
      Number(body.hub_lng) || 77.6412,
      Number(body.adj) || 0
    )
    .run();

  return c.json({ ok: true, id });
});

adminRoutes.post('/slots', async (c) => {
  const body = await c.req
    .json<{
      id?: string;
      portal?: string;
      name: string;
      window?: string;
      fee?: number;
      enabled?: boolean;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const id = String(body.id || `s-${Date.now()}`);
  const portal = String(body.portal || 'home');
  await c.env.DB.prepare(
    `INSERT INTO delivery_slots (id, portal, name, window_label, fee_paise, enabled)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       window_label = excluded.window_label,
       fee_paise = excluded.fee_paise,
       enabled = excluded.enabled`
  )
    .bind(
      id,
      portal,
      String(body.name || 'Slot'),
      String(body.window || body.name || 'Standard'),
      Math.round((Number(body.fee) || 0) * 100),
      body.enabled === false ? 0 : 1
    )
    .run();

  return c.json({ ok: true, id });
});

adminRoutes.get('/quotes', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT * FROM quotes ORDER BY created_at DESC LIMIT 100`).all();
  return c.json({ quotes: results });
});

adminRoutes.post('/quotes/:quoteId/send-quote', async (c) => {
  const quoteId = c.req.param('quoteId');
  const body = await c.req
    .json<{
      items?: Array<{ name: string; qty: number; unit?: string; rate: number }>;
      deliveryFee?: number;
      notes?: string;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const existing = await c.env.DB.prepare(`SELECT id, phone FROM quotes WHERE id = ?`)
    .bind(quoteId)
    .first<{ id: string; phone: string }>();
  if (!existing) return c.json({ error: 'Quote not found' }, 404);

  const items = Array.isArray(body.items) ? body.items : [];
  const subRupees = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.rate) || 0), 0);
  const feeRupees = Number(body.deliveryFee) || 0;
  const totalPaise = Math.round((subRupees + feeRupees) * 100);

  await c.env.DB.prepare(
    `UPDATE quotes
     SET items_json = ?, delivery_fee_paise = ?, total_paise = ?, notes = COALESCE(?, notes), status = 'Quoted'
     WHERE id = ?`
  )
    .bind(JSON.stringify(items), Math.round(feeRupees * 100), totalPaise, body.notes ?? null, quoteId)
    .run();

  await sendQuotationReadyWhatsApp(c.env, {
    phone: existing.phone,
    quoteId,
    totalRupees: (totalPaise / 100).toFixed(2)
  });

  return c.json({ ok: true, id: quoteId, status: 'Quoted', total_paise: totalPaise });
});

adminRoutes.get('/riders', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT * FROM riders ORDER BY id ASC`).all();
  return c.json({ riders: results });
});

adminRoutes.get('/customers', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.phone, u.active_portal, u.zone_id, u.created_at,
            COUNT(o.id) AS total_orders,
            COALESCE(SUM(o.total_paise), 0) AS total_spent_paise
     FROM users u
     LEFT JOIN orders o ON o.user_id = u.id
     WHERE u.role = 'customer'
     GROUP BY u.id
     ORDER BY u.created_at DESC LIMIT 100`
  ).all();
  return c.json({ customers: results });
});
