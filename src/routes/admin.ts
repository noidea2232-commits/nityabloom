import { Hono } from 'hono';
import { requireAdmin } from '../lib/session';
import { sendQuotationReadyWhatsApp } from '../lib/whatsapp';
import type { AppVariables, CategoryMode, Env } from '../types';

export const adminRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

adminRoutes.use('*', requireAdmin);

adminRoutes.get('/orders', async (c) => {
  const mode = c.req.query('mode');
  const status = c.req.query('status');
  const q = c.req.query('q')?.trim().toLowerCase() || '';

  let sql = `SELECT o.*, u.full_name AS customer_name, u.phone_e164 AS customer_phone, r.full_name AS rider_name
             FROM orders o
             JOIN users u ON u.id = o.user_id
             LEFT JOIN riders r ON r.id = o.rider_id
             WHERE 1=1`;
  const binds: unknown[] = [];

  if (mode && ['home', 'hotel', 'custom'].includes(mode)) {
    sql += ` AND o.category_mode = ?`;
    binds.push(mode);
  }
  if (status) {
    sql += ` AND o.status = ?`;
    binds.push(status);
  }
  sql += ` ORDER BY o.id DESC LIMIT 100`;

  const { results } = await c.env.DB.prepare(sql).bind(...binds).all<Record<string, unknown>>();
  const filtered = q
    ? results.filter(
        (r) =>
          String(r.order_number || '').toLowerCase().includes(q) ||
          String(r.customer_phone || '').toLowerCase().includes(q) ||
          String(r.customer_name || '').toLowerCase().includes(q) ||
          String(r.pincode || '').toLowerCase().includes(q)
      )
    : results;

  return c.json({ orders: filtered });
});

adminRoutes.post('/orders/:orderNumber/assign-rider', async (c) => {
  const admin = c.get('user')!;
  const orderNumber = c.req.param('orderNumber');
  const body = await c.req.json<{ rider_id?: number }>().catch(() => ({} as { rider_id?: number }));
  const riderId = Number(body.rider_id);
  if (!Number.isInteger(riderId)) {
    return c.json({ error: 'Valid rider_id is required' }, 400);
  }

  const [order, rider] = await Promise.all([
    c.env.DB.prepare(`SELECT id, status FROM orders WHERE order_number = ?`).bind(orderNumber).first<{ id: number; status: string }>(),
    c.env.DB.prepare(`SELECT id, full_name, approval_status FROM riders WHERE id = ?`).bind(riderId).first<{ id: number; full_name: string; approval_status: string }>()
  ]);

  if (!order) return c.json({ error: 'Order not found' }, 404);
  if (!rider) return c.json({ error: 'Rider not found' }, 404);
  if (rider.approval_status !== 'approved') {
    return c.json({ error: `Cannot assign order: rider '${rider.full_name}' is ${rider.approval_status}` }, 400);
  }

  await Promise.all([
    c.env.DB.prepare(
      `UPDATE orders SET rider_id = ?, status = 'assigned', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    )
      .bind(rider.id, order.id)
      .run(),
    c.env.DB.prepare(`UPDATE delivery_tracking SET rider_id = ? WHERE order_id = ?`)
      .bind(rider.id, order.id)
      .run(),
    c.env.DB.prepare(
      `INSERT INTO order_events (order_id, event_type, actor_type, actor_id, payload_json)
       VALUES (?, 'rider_assigned', 'admin', ?, ?)`
    )
      .bind(order.id, String(admin.id), JSON.stringify({ rider_id: rider.id, rider_name: rider.full_name }))
      .run()
  ]);

  return c.json({ ok: true, order_number: orderNumber, rider_id: rider.id, status: 'assigned' });
});

adminRoutes.post('/catalog', async (c) => {
  const body = await c.req.json<{
    id?: number;
    slug?: string;
    name?: string;
    short_name?: string;
    category?: string;
    category_mode?: CategoryMode;
    pack_label?: string;
    unit?: string;
    description?: string;
    image_url?: string;
    is_visible?: number;
    price_paise?: number;
    stock_qty?: number;
    in_stock?: number;
    zone_id?: number | null;
    slot_id?: number | null;
  }>().catch(() => ({} as Record<string, unknown>));

  if (!body.slug || !body.name || !body.category || !body.category_mode || !body.pack_label || !body.unit) {
    return c.json({ error: 'slug, name, category, category_mode, pack_label, and unit are required' }, 400);
  }

  const existing = await c.env.DB.prepare(`SELECT id FROM products WHERE slug = ?`)
    .bind(body.slug)
    .first<{ id: number }>();

  let productId: number;
  if (existing) {
    productId = existing.id;
    await c.env.DB.prepare(
      `UPDATE products
       SET name = ?, short_name = ?, category = ?, category_mode = ?, pack_label = ?, unit = ?,
           description = ?, image_url = ?, is_visible = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`
    )
      .bind(
        body.name,
        body.short_name || body.name,
        body.category,
        body.category_mode,
        body.pack_label,
        body.unit,
        body.description || null,
        body.image_url || null,
        body.is_visible ?? 1,
        productId
      )
      .run();
  } else {
    const res = await c.env.DB.prepare(
      `INSERT INTO products (slug, name, short_name, category, category_mode, pack_label, unit, description, image_url, is_visible)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        body.slug,
        body.name,
        body.short_name || body.name,
        body.category,
        body.category_mode,
        body.pack_label,
        body.unit,
        body.description || null,
        body.image_url || null,
        body.is_visible ?? 1
      )
      .run();
    productId = Number(res.meta.last_row_id);
  }

  if (typeof body.price_paise === 'number') {
    const zoneId = body.zone_id ?? null;
    const slotId = body.slot_id ?? null;
    const existingPrice = await c.env.DB.prepare(
      `SELECT id, price_paise FROM product_pricing
       WHERE product_id = ? AND category_mode = ? AND COALESCE(zone_id, 0) = COALESCE(?, 0) AND COALESCE(slot_id, 0) = COALESCE(?, 0)`
    )
      .bind(productId, body.category_mode, zoneId, slotId)
      .first<{ id: number; price_paise: number }>();

    if (existingPrice) {
      await c.env.DB.prepare(
        `UPDATE product_pricing
         SET yesterday_price_paise = ?, price_paise = ?, stock_qty = COALESCE(?, stock_qty), in_stock = COALESCE(?, in_stock),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      )
        .bind(existingPrice.price_paise, body.price_paise, body.stock_qty ?? null, body.in_stock ?? null, existingPrice.id)
        .run();
    } else {
      await c.env.DB.prepare(
        `INSERT INTO product_pricing (product_id, category_mode, zone_id, slot_id, price_paise, stock_qty, in_stock)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(productId, body.category_mode, zoneId, slotId, body.price_paise, body.stock_qty ?? 50, body.in_stock ?? 1)
        .run();
    }
  }

  return c.json({ ok: true, product_id: productId, slug: body.slug });
});

adminRoutes.post('/pricing/bulk-adjust', async (c) => {
  const body = await c.req.json<{ category_mode?: CategoryMode; pct_delta?: number }>().catch(() => ({} as { category_mode?: CategoryMode; pct_delta?: number }));
  const mode = body.category_mode;
  const pct = Number(body.pct_delta);
  if (!mode || !['home', 'hotel', 'custom'].includes(mode) || !Number.isFinite(pct)) {
    return c.json({ error: 'Valid category_mode and numeric pct_delta are required' }, 400);
  }

  const multiplier = 1 + pct / 100;
  const res = await c.env.DB.prepare(
    `UPDATE product_pricing
     SET yesterday_price_paise = price_paise,
         price_paise = CAST(ROUND(price_paise * ?) AS INTEGER),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE category_mode = ?`
  )
    .bind(multiplier, mode)
    .run();

  return c.json({ ok: true, category_mode: mode, pct_delta: pct, updated_rows: res.meta.changes });
});

adminRoutes.post('/zones', async (c) => {
  const body = await c.req.json<{
    code?: string;
    name?: string;
    area?: string;
    short_area?: string;
    eta_label?: string;
    default_address?: string;
    pincodes?: string[];
    delivery_fee_paise?: number;
    price_adjustment_pct?: number;
    is_serviceable?: number;
  }>().catch(() => ({} as Record<string, unknown>));

  if (!body.code || !body.name || !body.area) {
    return c.json({ error: 'code, name, and area are required' }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO zones (code, name, area, short_area, eta_label, default_address, pincodes_json, delivery_fee_paise, price_adjustment_pct, is_serviceable)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET
       name = excluded.name,
       area = excluded.area,
       short_area = excluded.short_area,
       eta_label = excluded.eta_label,
       default_address = excluded.default_address,
       pincodes_json = excluded.pincodes_json,
       delivery_fee_paise = excluded.delivery_fee_paise,
       price_adjustment_pct = excluded.price_adjustment_pct,
       is_serviceable = excluded.is_serviceable`
  )
    .bind(
      body.code,
      body.name,
      body.area,
      body.short_area || body.area,
      body.eta_label || '45–60 min',
      body.default_address || body.area,
      JSON.stringify(Array.isArray(body.pincodes) ? body.pincodes : []),
      Number(body.delivery_fee_paise) || 0,
      Number(body.price_adjustment_pct) || 0,
      body.is_serviceable ?? 1
    )
    .run();

  return c.json({ ok: true, code: body.code });
});

adminRoutes.post('/slots', async (c) => {
  const body = await c.req.json<{
    slot_code?: string;
    category_mode?: CategoryMode;
    label?: string;
    window_text?: string;
    fee_paise?: number;
    is_enabled?: number;
  }>().catch(() => ({} as Record<string, unknown>));

  if (!body.slot_code || !body.category_mode || !body.label) {
    return c.json({ error: 'slot_code, category_mode, and label are required' }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO delivery_slots (slot_code, category_mode, label, window_text, fee_paise, is_enabled)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(slot_code) DO UPDATE SET
       label = excluded.label,
       window_text = excluded.window_text,
       fee_paise = excluded.fee_paise,
       is_enabled = excluded.is_enabled`
  )
    .bind(
      body.slot_code,
      body.category_mode,
      body.label,
      body.window_text || body.label,
      Number(body.fee_paise) || 0,
      body.is_enabled ?? 1
    )
    .run();

  return c.json({ ok: true, slot_code: body.slot_code });
});

adminRoutes.get('/quotations', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT q.*, u.full_name AS customer_name, u.phone_e164 AS customer_phone
     FROM quotations q
     JOIN users u ON u.id = q.user_id
     ORDER BY q.id DESC LIMIT 100`
  ).all();
  return c.json({ quotations: results });
});

adminRoutes.post('/quotations/:quoteNumber/send-quote', async (c) => {
  const quoteNumber = c.req.param('quoteNumber');
  const body = await c.req.json<{
    items?: Array<{ name: string; qty: number; unit?: string; notes?: string; rate_paise: number }>;
    delivery_fee_paise?: number;
    notes?: string;
    valid_until?: string;
  }>().catch(() => ({} as Record<string, unknown>));

  const existing = await c.env.DB.prepare(
    `SELECT q.id, q.user_id, u.phone_e164
     FROM quotations q
     JOIN users u ON u.id = q.user_id
     WHERE q.quote_number = ?`
  )
    .bind(quoteNumber)
    .first<{ id: number; user_id: number; phone_e164: string }>();
  if (!existing) return c.json({ error: 'Quotation not found' }, 404);

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return c.json({ error: 'Priced items are required' }, 400);

  const subtotalPaise = items.reduce((sum, it) => sum + Number(it.qty || 0) * Number(it.rate_paise || 0), 0);
  const deliveryFeePaise = Number(body.delivery_fee_paise) || 0;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const validUntil = body.valid_until || new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  await c.env.DB.prepare(
    `UPDATE quotations
     SET items_json = ?, delivery_fee_paise = ?, subtotal_paise = ?, total_paise = ?,
         notes = COALESCE(?, notes), status = 'quoted', valid_until = ?,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`
  )
    .bind(JSON.stringify(items), deliveryFeePaise, subtotalPaise, totalPaise, body.notes ?? null, validUntil, existing.id)
    .run();

  await sendQuotationReadyWhatsApp(c.env, c.env.DB, {
    userId: existing.user_id,
    phoneE164: existing.phone_e164,
    quoteNumber,
    totalRupees: (totalPaise / 100).toFixed(2)
  });

  return c.json({
    ok: true,
    quote_number: quoteNumber,
    status: 'quoted',
    subtotal_paise: subtotalPaise,
    delivery_fee_paise: deliveryFeePaise,
    total_paise: totalPaise,
    valid_until: validUntil
  });
});

adminRoutes.get('/riders', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT r.id, r.user_id, r.full_name, r.phone_e164, r.hub_name, r.zone_id, r.vehicle_type, r.capacity_kg,
            r.approval_status, r.is_on_duty, r.last_lat, r.last_lng, r.last_location_at,
            COUNT(o.id) AS active_orders_count
     FROM riders r
     LEFT JOIN orders o ON o.rider_id = r.id AND o.status IN ('assigned', 'accepted', 'out_for_delivery')
     GROUP BY r.id
     ORDER BY r.id ASC`
  ).all();
  return c.json({ riders: results });
});

adminRoutes.post('/riders/:riderId/approval', async (c) => {
  const riderId = Number(c.req.param('riderId'));
  const body = await c.req.json<{ approval_status?: string }>().catch(() => ({} as { approval_status?: string }));
  const nextStatus = body.approval_status;
  if (!Number.isInteger(riderId) || !nextStatus || !['pending', 'approved', 'suspended'].includes(nextStatus)) {
    return c.json({ error: 'Valid riderId and approval_status (pending|approved|suspended) are required' }, 400);
  }

  const existing = await c.env.DB.prepare(`SELECT id FROM riders WHERE id = ?`).bind(riderId).first<{ id: number }>();
  if (!existing) return c.json({ error: 'Rider not found' }, 404);

  if (nextStatus === 'approved') {
    await c.env.DB.prepare(`UPDATE riders SET approval_status = 'approved' WHERE id = ?`).bind(riderId).run();
  } else {
    await c.env.DB.prepare(`UPDATE riders SET approval_status = ?, is_on_duty = 0 WHERE id = ?`)
      .bind(nextStatus, riderId)
      .run();
  }

  return c.json({ ok: true, rider_id: riderId, approval_status: nextStatus });
});

adminRoutes.get('/customers', async (c) => {
  const q = c.req.query('q')?.trim().toLowerCase() || '';
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.phone_e164, u.full_name, u.category_mode, u.default_zone_id, u.created_at,
            COUNT(o.id) AS order_count,
            COALESCE(SUM(o.total_paise), 0) AS total_spent_paise
     FROM users u
     LEFT JOIN orders o ON o.user_id = u.id
     WHERE u.role = 'customer'
     GROUP BY u.id
     ORDER BY u.id DESC LIMIT 100`
  ).all<Record<string, unknown>>();

  const filtered = q
    ? results.filter(
        (u) =>
          String(u.full_name || '').toLowerCase().includes(q) ||
          String(u.phone_e164 || '').toLowerCase().includes(q)
      )
    : results;

  return c.json({ customers: filtered });
});

adminRoutes.get('/analytics', async (c) => {
  const [totals, byMode, activeRiders] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COUNT(*) AS total_orders, COALESCE(SUM(total_paise), 0) AS total_revenue_paise
       FROM orders WHERE status != 'cancelled' AND status != 'failed'`
    ).first<{ total_orders: number; total_revenue_paise: number }>(),
    c.env.DB.prepare(
      `SELECT category_mode, COUNT(*) AS orders_count, COALESCE(SUM(total_paise), 0) AS revenue_paise
       FROM orders WHERE status != 'cancelled' AND status != 'failed'
       GROUP BY category_mode`
    ).all(),
    c.env.DB.prepare(`SELECT COUNT(*) AS count FROM riders WHERE is_on_duty = 1`).first<{ count: number }>()
  ]);

  return c.json({
    total_orders: totals?.total_orders ?? 0,
    total_revenue_paise: totals?.total_revenue_paise ?? 0,
    active_riders: activeRiders?.count ?? 0,
    mode_breakdown: byMode.results
  });
});
