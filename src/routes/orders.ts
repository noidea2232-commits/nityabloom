import { Hono } from 'hono';
import {
  generateFourDigitOtp,
  generateOrderNumber,
  generateQuoteNumber,
  generateRandomToken,
  sha256Hex
} from '../lib/crypto';
import { computeOrderPricing, type OrderLineRequest } from '../lib/pricing';
import { requireAuth } from '../lib/session';
import type { AppVariables, CategoryMode, Env } from '../types';

export const orderRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const quotationRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

orderRoutes.use('*', requireAuth);

orderRoutes.post('/', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json<{
    category_mode?: CategoryMode;
    zone_id?: number;
    slot_id?: number;
    pincode?: string;
    delivery_address?: Record<string, unknown> | string;
    items?: OrderLineRequest[];
  }>().catch(() => ({} as Record<string, unknown>));

  const mode = (body.category_mode as CategoryMode) || 'home';
  if (mode !== 'home' && mode !== 'hotel') {
    return c.json({ error: 'Direct checkout supports home or hotel mode. Use /api/quotations for custom.' }, 400);
  }

  const pincode = typeof body.pincode === 'string' ? body.pincode.trim() : '';
  const slotId = Number(body.slot_id);
  if (!/^\d{6}$/.test(pincode) || !Number.isInteger(slotId)) {
    return c.json({ error: 'Valid 6-digit pincode and slot_id are required' }, 400);
  }

  const priced = await computeOrderPricing(c.env.DB, {
    mode,
    zoneId: body.zone_id ? Number(body.zone_id) : null,
    pincode,
    slotId,
    items: Array.isArray(body.items) ? (body.items as OrderLineRequest[]) : []
  });

  if (!priced.ok) {
    return c.json({ error: priced.error }, priced.status as 400);
  }

  const orderNumber = generateOrderNumber();
  const addressJson =
    typeof body.delivery_address === 'string'
      ? JSON.stringify({ line1: body.delivery_address, pincode })
      : JSON.stringify(body.delivery_address || { line1: priced.data.zone.default_address, pincode });

  const orderRes = await c.env.DB.prepare(
    `INSERT INTO orders (
       order_number, user_id, category_mode, zone_id, slot_id,
       delivery_address_json, pincode, subtotal_paise, delivery_fee_paise, total_paise,
       status, payment_status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', 'pending')`
  )
    .bind(
      orderNumber,
      user.id,
      mode,
      priced.data.zone.id,
      priced.data.slot.id,
      addressJson,
      pincode,
      priced.data.subtotal_paise,
      priced.data.delivery_fee_paise,
      priced.data.total_paise
    )
    .run();

  const orderId = Number(orderRes.meta.last_row_id);

  for (const item of priced.data.items) {
    await c.env.DB.prepare(
      `INSERT INTO order_items (order_id, product_id, item_name, pack_label, qty, unit_price_paise, line_total_paise)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(orderId, item.product_id, item.item_name, item.pack_label, item.qty, item.unit_price_paise, item.line_total_paise)
      .run();
  }

  const trackingToken = generateRandomToken(32);
  const handoverOtp = generateFourDigitOtp();
  const otpHash = await sha256Hex(`${orderNumber}:${handoverOtp}:${c.env.SESSION_SECRET || 'nb-default'}`);

  await c.env.DB.prepare(
    `INSERT INTO delivery_tracking (order_id, tracking_token, otp_hash, gps_locked)
     VALUES (?, ?, ?, 0)`
  )
    .bind(orderId, trackingToken, otpHash)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO order_events (order_id, event_type, actor_type, actor_id, payload_json)
     VALUES (?, 'order_created', 'customer', ?, ?)`
  )
    .bind(orderId, String(user.id), JSON.stringify({ total_paise: priced.data.total_paise }))
    .run();

  return c.json(
    {
      ok: true,
      order: {
        id: orderId,
        order_number: orderNumber,
        category_mode: mode,
        status: 'pending_payment',
        payment_status: 'pending',
        subtotal_paise: priced.data.subtotal_paise,
        delivery_fee_paise: priced.data.delivery_fee_paise,
        total_paise: priced.data.total_paise,
        zone: priced.data.zone.name,
        slot: priced.data.slot.label,
        items: priced.data.items,
        tracking_token: trackingToken,
        handover_otp: handoverOtp
      }
    },
    201
  );
});

orderRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const { results } = await c.env.DB.prepare(
    `SELECT o.*, dt.tracking_token, dt.gps_locked, dt.delivered_at, dt.expires_at
     FROM orders o
     LEFT JOIN delivery_tracking dt ON dt.order_id = o.id
     WHERE o.user_id = ?
     ORDER BY o.id DESC LIMIT 50`
  )
    .bind(user.id)
    .all();

  return c.json({ orders: results });
});

orderRoutes.get('/:orderNumber', async (c) => {
  const user = c.get('user')!;
  const orderNumber = c.req.param('orderNumber');

  const order = await c.env.DB.prepare(
    `SELECT o.*, dt.tracking_token, dt.gps_locked, dt.delivered_at, dt.expires_at
     FROM orders o
     LEFT JOIN delivery_tracking dt ON dt.order_id = o.id
     WHERE o.order_number = ? AND o.user_id = ?`
  )
    .bind(orderNumber, user.id)
    .first<{ id: number }>();

  if (!order) {
    return c.json({ error: 'Order not found' }, 404);
  }

  const [{ results: items }, { results: events }] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM order_items WHERE order_id = ?`).bind(order.id).all(),
    c.env.DB.prepare(`SELECT * FROM order_events WHERE order_id = ? ORDER BY id ASC`).bind(order.id).all()
  ]);

  return c.json({ order, items, events });
});

// ============================================================================
// CUSTOM QUOTATIONS
// ============================================================================

quotationRoutes.use('*', requireAuth);

quotationRoutes.post('/', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json<{
    zone_id?: number;
    delivery_date?: string;
    delivery_address?: string;
    notes?: string;
    items?: Array<{ name: string; qty: number; unit?: string; notes?: string }>;
  }>().catch(() => ({} as Record<string, unknown>));

  const deliveryDate = typeof body.delivery_date === 'string' ? body.delivery_date.trim() : '';
  const deliveryAddress = typeof body.delivery_address === 'string' ? body.delivery_address.trim() : '';
  const items = Array.isArray(body.items) ? body.items : [];

  if (!deliveryDate || !deliveryAddress || items.length === 0) {
    return c.json({ error: 'delivery_date, delivery_address, and at least one item are required' }, 400);
  }

  const quoteNumber = generateQuoteNumber();
  await c.env.DB.prepare(
    `INSERT INTO quotations (quote_number, user_id, zone_id, delivery_date, delivery_address, items_json, notes, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
  )
    .bind(
      quoteNumber,
      user.id,
      body.zone_id ? Number(body.zone_id) : user.default_zone_id,
      deliveryDate,
      deliveryAddress,
      JSON.stringify(items),
      typeof body.notes === 'string' ? body.notes.trim() : null
    )
    .run();

  return c.json({ ok: true, quote_number: quoteNumber, status: 'pending' }, 201);
});

quotationRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM quotations WHERE user_id = ? ORDER BY id DESC LIMIT 50`
  )
    .bind(user.id)
    .all();

  return c.json({ quotations: results });
});

quotationRoutes.get('/:quoteNumber', async (c) => {
  const user = c.get('user')!;
  const quoteNumber = c.req.param('quoteNumber');
  const quote = await c.env.DB.prepare(
    `SELECT * FROM quotations WHERE quote_number = ? AND user_id = ?`
  )
    .bind(quoteNumber, user.id)
    .first();

  if (!quote) return c.json({ error: 'Quotation not found' }, 404);
  return c.json({ quotation: quote });
});

quotationRoutes.post('/:quoteNumber/approve', async (c) => {
  const user = c.get('user')!;
  const quoteNumber = c.req.param('quoteNumber');
  const quote = await c.env.DB.prepare(
    `SELECT * FROM quotations WHERE quote_number = ? AND user_id = ?`
  )
    .bind(quoteNumber, user.id)
    .first<{ id: number; status: string; total_paise: number; valid_until: string | null }>();

  if (!quote) return c.json({ error: 'Quotation not found' }, 404);
  if (quote.status !== 'quoted') {
    return c.json({ error: `Quotation cannot be approved in status '${quote.status}'` }, 400);
  }
  if (quote.valid_until && quote.valid_until < new Date().toISOString()) {
    await c.env.DB.prepare(`UPDATE quotations SET status = 'expired' WHERE id = ?`).bind(quote.id).run();
    return c.json({ error: 'Quotation has expired' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE quotations SET status = 'approved', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
  )
    .bind(quote.id)
    .run();

  return c.json({ ok: true, quote_number: quoteNumber, status: 'approved', total_paise: quote.total_paise });
});
