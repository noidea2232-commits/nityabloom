import { Hono } from 'hono';
import { generateFourDigitOtp, generateOrderNumber, generateQuoteNumber } from '../lib/crypto';
import {
  checkPhonePeStatus,
  decodeBase64Utf8,
  initiatePhonePePayment,
  isPhonePeMockMode,
  verifyPhonePeXVerify
} from '../lib/phonepe';
import { requireAuth, resolveSessionUser } from '../lib/session';
import { sendOrderConfirmedWhatsApp } from '../lib/whatsapp';
import type { AppVariables, Env } from '../types';

export const orderRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const quoteRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const checkoutRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const webhookRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

async function finalizeOrderPayment(
  env: Env,
  originUrl: string,
  orderId: string,
  txnId: string
): Promise<{ ok: boolean; duplicate: boolean }> {
  const order = await env.DB.prepare(
    `SELECT o.id, o.user_id, o.portal, o.payment_status, u.phone
     FROM orders o
     JOIN users u ON u.id = o.user_id
     WHERE o.id = ?`
  )
    .bind(orderId)
    .first<{ id: string; user_id: string; portal: string; payment_status: string; phone: string }>();

  if (!order) return { ok: false, duplicate: false };
  if (order.payment_status === 'Paid') return { ok: true, duplicate: true };

  const deliveryOtp = generateFourDigitOtp();
  await Promise.all([
    env.DB.prepare(
      `UPDATE orders
       SET payment_status = 'Paid',
           payment_txn_id = ?,
           delivery_otp = ?,
           otp_status = 'Pending verification',
           status_badge = 'Order confirmed'
       WHERE id = ? AND payment_status != 'Paid'`
    )
      .bind(txnId, deliveryOtp, orderId)
      .run(),
    env.DB.prepare(`DELETE FROM carts WHERE user_id = ? AND portal = ?`)
      .bind(order.user_id, order.portal)
      .run()
  ]);

  const trackingUrl = `${originUrl}/stitch_ntiyabloom_2.0/nityabloom_home_order_tracking_nb_10482/code.html?orderId=${encodeURIComponent(orderId)}`;
  await sendOrderConfirmedWhatsApp(env, {
    phone: order.phone,
    orderId,
    trackingUrl,
    deliveryOtp
  });

  return { ok: true, duplicate: false };
}

// ============================================================================
// CHECKOUT & PHONEPE
// ============================================================================

checkoutRoutes.post('/phonepe-init', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await c.req
    .json<{
      portal?: string;
      zoneId?: string | number;
      slotId?: string;
      addressText?: string;
      customerLat?: number;
      customerLng?: number;
      quoteId?: string;
      items?: Array<{ id?: string; product_id?: string; packKey?: string; pack?: string; qty: number }>;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const origin = new URL(c.req.url).origin;

  // Case 1: Paying for an approved/quoted Custom Quote
  if (typeof body.quoteId === 'string' && body.quoteId) {
    const quote = await c.env.DB.prepare(`SELECT * FROM quotes WHERE id = ? AND user_id = ?`)
      .bind(body.quoteId, user.id)
      .first<{
        id: string;
        total_paise: number;
        address_text: string;
        customer_lat: number | null;
        customer_lng: number | null;
        items_json: string;
        delivery_label: string;
        status: string;
      }>();

    if (!quote) return c.json({ error: 'Quote not found' }, 404);
    if (quote.total_paise <= 0) return c.json({ error: 'Quote has not been priced yet' }, 400);

    const orderId = generateOrderNumber();
    const nowIso = new Date().toISOString();
    await c.env.DB.prepare(
      `INSERT INTO orders (
         id, user_id, portal, address_text, customer_lat, customer_lng,
         zone_label, slot_label, items_json, items_summary, total_paise,
         payment_status, status_badge, date_iso, created_at
       ) VALUES (?, ?, 'custom', ?, ?, ?, 'Custom Zone', ?, ?, ?, ?, 'Pending', 'Awaiting payment', ?, ?)`
    )
      .bind(
        orderId,
        user.id,
        quote.address_text,
        quote.customer_lat,
        quote.customer_lng,
        quote.delivery_label,
        quote.items_json,
        `Custom Quote ${quote.id}`,
        quote.total_paise,
        nowIso.slice(0, 10),
        nowIso
      )
      .run();

    const payRes = await initiatePhonePePayment(c.env, {
      merchantTransactionId: orderId,
      merchantUserId: user.id,
      amountPaise: quote.total_paise,
      mobileNumber: user.phone
    });
    if (!payRes.ok) return c.json({ error: payRes.error }, 502);

    const redirectUrl = payRes.mock
      ? `${origin}/api/v1/checkout/phonepe-return?orderId=${encodeURIComponent(orderId)}&quoteId=${encodeURIComponent(quote.id)}&mock=1`
      : payRes.redirect_url;

    return c.json({ ok: true, orderId, total_paise: quote.total_paise, redirectUrl, mock: payRes.mock });
  }

  // Case 2: Home or Hotel Cart Checkout
  const portal = body.portal === 'hotel' ? 'hotel' : 'home';
  const reqItems = Array.isArray(body.items) ? body.items : [];
  if (!reqItems.length) {
    return c.json({ error: 'Order must contain at least one item' }, 400);
  }

  const zoneIdStr = body.zoneId ? (String(body.zoneId).startsWith('z') || String(body.zoneId).startsWith('hz') ? String(body.zoneId) : `${portal === 'hotel' ? 'hz' : 'z'}${body.zoneId}`) : (portal === 'hotel' ? 'hz1' : 'z1');
  const zone = await c.env.DB.prepare(`SELECT * FROM delivery_zones WHERE id = ?`).bind(zoneIdStr).first<{
    id: string;
    name: string;
    fee_paise: number;
    rate_adjustment_pct: number;
  }>();
  const zoneFeePaise = zone?.fee_paise ?? 2900;
  const zoneLabel = zone?.name ?? 'Zone 1';
  const adjPct = zone?.rate_adjustment_pct ?? 0;

  let slotFeePaise = 0;
  let slotLabel = portal === 'hotel' ? 'Within 24 hours' : '30-40 min Express';
  if (typeof body.slotId === 'string' && body.slotId) {
    const slot = await c.env.DB.prepare(`SELECT * FROM delivery_slots WHERE id = ? AND enabled = 1`)
      .bind(body.slotId)
      .first<{ name: string; fee_paise: number }>();
    if (slot) {
      slotFeePaise = slot.fee_paise;
      slotLabel = slot.name;
    }
  }

  let subtotalPaise = 0;
  const resolvedLines: Array<{ id: string; name: string; pack: string; qty: number; price_paise: number }> = [];

  for (const line of reqItems) {
    const qty = Number(line.qty);
    if (!Number.isInteger(qty) || qty <= 0 || qty > 1000) {
      return c.json({ error: 'Invalid item quantity' }, 400);
    }
    const prodId = String(line.product_id || line.id || '');
    const product = await c.env.DB.prepare(`SELECT * FROM products WHERE id = ? AND visibility = 'visible'`)
      .bind(prodId)
      .first<{ id: string; name: string; stock_status: string }>();
    if (!product || product.stock_status === 'out') {
      return c.json({ error: `Product ${prodId} is unavailable` }, 400);
    }

    const { results: packs } = await c.env.DB.prepare(`SELECT * FROM product_packs WHERE product_id = ?`)
      .bind(product.id)
      .all<{ label: string; pack_key: string; price_paise: number; is_default: number }>();

    const wantedPack = String(line.packKey || line.pack || '').toLowerCase();
    const chosenPack =
      packs.find((p) => p.pack_key.toLowerCase() === wantedPack || p.label.toLowerCase() === wantedPack) ||
      packs.find((p) => p.is_default === 1) ||
      packs[0];

    if (!chosenPack) {
      return c.json({ error: `No pricing pack found for ${product.name}` }, 400);
    }

    const unitPricePaise = Math.round(chosenPack.price_paise * (1 + adjPct / 100));
    subtotalPaise += unitPricePaise * qty;
    resolvedLines.push({
      id: product.id,
      name: product.name,
      pack: chosenPack.label,
      qty,
      price_paise: unitPricePaise
    });
  }

  const deliveryFeePaise = slotFeePaise > 0 ? slotFeePaise : zoneFeePaise;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const orderId = generateOrderNumber();
  const nowIso = new Date().toISOString();
  const itemsSummary = resolvedLines.map((l) => `${l.qty} × ${l.name} (${l.pack})`).join(', ');

  await c.env.DB.prepare(
    `INSERT INTO orders (
       id, user_id, portal, address_text, customer_lat, customer_lng,
       zone_label, slot_label, items_json, items_summary, total_paise,
       payment_status, status_badge, date_iso, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Awaiting payment', ?, ?)`
  )
    .bind(
      orderId,
      user.id,
      portal,
      typeof body.addressText === 'string' && body.addressText.trim() ? body.addressText.trim() : 'Bengaluru',
      typeof body.customerLat === 'number' ? body.customerLat : null,
      typeof body.customerLng === 'number' ? body.customerLng : null,
      zoneLabel,
      slotLabel,
      JSON.stringify(resolvedLines),
      itemsSummary,
      totalPaise,
      nowIso.slice(0, 10),
      nowIso
    )
    .run();

  const payRes = await initiatePhonePePayment(c.env, {
    merchantTransactionId: orderId,
    merchantUserId: user.id,
    amountPaise: totalPaise,
    mobileNumber: user.phone
  });
  if (!payRes.ok) return c.json({ error: payRes.error }, 502);

  const redirectUrl = payRes.mock
    ? `${origin}/api/v1/checkout/phonepe-return?orderId=${encodeURIComponent(orderId)}&mock=1`
    : payRes.redirect_url;

  return c.json({ ok: true, orderId, total_paise: totalPaise, redirectUrl, mock: payRes.mock });
});

checkoutRoutes.get('/phonepe-return', async (c) => {
  const orderId = c.req.query('orderId') || '';
  const quoteId = c.req.query('quoteId') || '';
  const isMock = c.req.query('mock') === '1';
  const origin = new URL(c.req.url).origin;

  if (!orderId) {
    return c.redirect(`${origin}/stitch_ntiyabloom_2.0/nityabloom_home_orders/code.html`);
  }

  const order = await c.env.DB.prepare(`SELECT id, portal, payment_status FROM orders WHERE id = ?`)
    .bind(orderId)
    .first<{ id: string; portal: string; payment_status: string }>();

  if (order && order.payment_status !== 'Paid') {
    if (isMock && isPhonePeMockMode(c.env)) {
      await finalizeOrderPayment(c.env, origin, orderId, `TXN-PP-MOCK-${Date.now()}`);
      if (quoteId) {
        await c.env.DB.prepare(`UPDATE quotes SET status = 'Paid' WHERE id = ?`).bind(quoteId).run();
      }
    } else {
      const remote = await checkPhonePeStatus(c.env, orderId);
      if (remote && remote.code === 'PAYMENT_SUCCESS') {
        await finalizeOrderPayment(c.env, origin, orderId, remote.data?.transactionId || `TXN-PP-${Date.now()}`);
        if (quoteId) {
          await c.env.DB.prepare(`UPDATE quotes SET status = 'Paid' WHERE id = ?`).bind(quoteId).run();
        }
      }
    }
  }

  const portal = order?.portal || 'home';
  if (portal === 'hotel') {
    return c.redirect(`${origin}/stitch_ntiyabloom_2.0/nityabloom_hotel_canteen_orders/code.html?orderId=${encodeURIComponent(orderId)}`);
  }
  if (portal === 'custom') {
    return c.redirect(`${origin}/stitch_ntiyabloom_2.0/nityabloom_custom_my_quotations/code.html?orderId=${encodeURIComponent(orderId)}`);
  }
  return c.redirect(`${origin}/stitch_ntiyabloom_2.0/nityabloom_home_order_tracking_nb_10482/code.html?orderId=${encodeURIComponent(orderId)}`);
});

webhookRoutes.post('/phonepe', async (c) => {
  const xVerify = c.req.header('x-verify') || c.req.header('X-VERIFY');
  const body = await c.req.json<{ response?: string }>().catch(() => ({} as { response?: string }));
  if (!body.response) return c.json({ error: 'Missing response' }, 400);

  const saltKey = c.env.PHONEPE_SALT_KEY || '';
  const saltIndex = c.env.PHONEPE_SALT_INDEX || '1';
  const valid = await verifyPhonePeXVerify(body.response, xVerify, saltKey, saltIndex);
  if (!valid) {
    return c.json({ error: 'Invalid X-VERIFY signature' }, 401);
  }

  let decoded: {
    code?: string;
    data?: { merchantTransactionId?: string; transactionId?: string; amount?: number };
  };
  try {
    decoded = JSON.parse(decodeBase64Utf8(body.response));
  } catch {
    return c.json({ error: 'Malformed response' }, 400);
  }

  const orderId = decoded.data?.merchantTransactionId;
  if (!orderId) return c.json({ error: 'Missing merchantTransactionId' }, 400);

  if (decoded.code === 'PAYMENT_SUCCESS') {
    const existingOrder = await c.env.DB.prepare(`SELECT total_paise FROM orders WHERE id = ?`)
      .bind(orderId)
      .first<{ total_paise: number }>();
    if (!existingOrder) return c.json({ error: 'Order not found' }, 404);
    if (typeof decoded.data?.amount === 'number' && decoded.data.amount !== existingOrder.total_paise) {
      return c.json({ error: 'Payment amount mismatch' }, 400);
    }
    const origin = new URL(c.req.url).origin;
    const res = await finalizeOrderPayment(c.env, origin, orderId, decoded.data?.transactionId || `TXN-PP-${Date.now()}`);
    if (!res.ok) return c.json({ error: 'Order not found' }, 404);
    return c.json({ ok: true, status: 'Paid', duplicate: res.duplicate });
  }

  await c.env.DB.prepare(`UPDATE orders SET payment_status = 'Failed', status_badge = 'Payment failed' WHERE id = ?`)
    .bind(orderId)
    .run();
  return c.json({ ok: true, status: 'Failed' });
});

// ============================================================================
// ORDERS & LIVE TRACKING
// ============================================================================

orderRoutes.get('/:orderId/track', async (c) => {
  const user = await resolveSessionUser(c);
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }

  const orderId = c.req.param('orderId');
  const order = await c.env.DB.prepare(
    `SELECT id, user_id, portal, address_text, customer_lat, customer_lng, zone_label, slot_label,
            rider_id, rider_name, rider_lat, rider_lng, eta_minutes, otp_status, status_badge
     FROM orders WHERE id = ?`
  )
    .bind(orderId)
    .first<{
      id: string;
      user_id: string;
      portal: string;
      address_text: string;
      customer_lat: number | null;
      customer_lng: number | null;
      zone_label: string;
      slot_label: string;
      rider_id: string | null;
      rider_name: string | null;
      rider_lat: number | null;
      rider_lng: number | null;
      eta_minutes: number | null;
      otp_status: string;
      status_badge: string;
    }>();

  if (!order) return c.json({ error: 'Order not found' }, 404);

  let isAssignedRider = false;
  if (user.role === 'rider' && order.rider_id) {
    const rider = await c.env.DB.prepare(`SELECT id FROM riders WHERE phone = ?`).bind(user.phone).first<{ id: string }>();
    isAssignedRider = Boolean(rider && rider.id === order.rider_id);
  }

  if (order.user_id !== user.id && user.role !== 'admin' && !isAssignedRider) {
    return c.json({ error: 'Forbidden' }, 403);
  }

  // WebSocket Upgrade -> forward to OrderTrackingRoom Durable Object
  if (c.req.header('Upgrade')?.toLowerCase() === 'websocket') {
    const id = c.env.ORDER_TRACKING.idFromName(orderId);
    const stub = c.env.ORDER_TRACKING.get(id);
    return stub.fetch(c.req.raw);
  }

  const isDelivered = order.status_badge === 'Delivered';
  return c.json({
    orderId: order.id,
    status_badge: order.status_badge,
    otp_status: order.otp_status,
    rider_name: order.rider_name,
    lat: isDelivered ? null : order.rider_lat,
    lng: isDelivered ? null : order.rider_lng,
    etaMin: isDelivered ? 0 : order.eta_minutes ?? 12,
    progress: isDelivered ? 1 : order.rider_lat ? 0.55 : 0.15
  });
});

orderRoutes.use('*', requireAuth);

orderRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const portal = c.req.query('portal');
  const { results } = portal
    ? await c.env.DB.prepare(`SELECT * FROM orders WHERE user_id = ? AND portal = ? ORDER BY created_at DESC LIMIT 50`)
        .bind(user.id, portal)
        .all()
    : await c.env.DB.prepare(`SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
        .bind(user.id)
        .all();

  return c.json({ orders: results });
});

orderRoutes.get('/:orderId', async (c) => {
  const user = c.get('user')!;
  const orderId = c.req.param('orderId');
  const order = await c.env.DB.prepare(`SELECT * FROM orders WHERE id = ?`).bind(orderId).first<Record<string, unknown>>();
  if (!order) return c.json({ error: 'Order not found' }, 404);
  if (order.user_id !== user.id && user.role !== 'admin') {
    return c.json({ error: 'Forbidden' }, 403);
  }
  // Mask delivery_otp for Admin; expose only to customer owner
  if (user.role === 'admin' && order.user_id !== user.id) {
    delete order.delivery_otp;
  }
  return c.json({ order });
});

// ============================================================================
// CUSTOM QUOTES
// ============================================================================

quoteRoutes.use('*', requireAuth);

quoteRoutes.post('/', async (c) => {
  const user = c.get('user')!;
  const body = await c.req
    .json<{
      title?: string;
      delivery_label?: string;
      address_text?: string;
      customer_lat?: number;
      customer_lng?: number;
      notes?: string;
      items?: Array<{ name: string; qty: number; unit?: string; rate?: number }>;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length || !body.address_text) {
    return c.json({ error: 'items and address_text are required' }, 400);
  }

  const quoteId = generateQuoteNumber();
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO quotes (
       id, user_id, customer_name, phone, title, delivery_label, address_text,
       customer_lat, customer_lng, status, items_json, notes, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)`
  )
    .bind(
      quoteId,
      user.id,
      user.name,
      user.phone,
      typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Custom Event Order',
      typeof body.delivery_label === 'string' ? body.delivery_label : 'Scheduled Event Delivery',
      String(body.address_text).trim(),
      typeof body.customer_lat === 'number' ? body.customer_lat : null,
      typeof body.customer_lng === 'number' ? body.customer_lng : null,
      JSON.stringify(items),
      typeof body.notes === 'string' ? body.notes : null,
      nowIso
    )
    .run();

  return c.json({ ok: true, id: quoteId, status: 'Pending' }, 201);
});

quoteRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const { results } = await c.env.DB.prepare(`SELECT * FROM quotes WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .bind(user.id)
    .all();
  return c.json({ quotes: results });
});

quoteRoutes.get('/:quoteId', async (c) => {
  const user = c.get('user')!;
  const quoteId = c.req.param('quoteId');
  const quote = await c.env.DB.prepare(`SELECT * FROM quotes WHERE id = ? AND user_id = ?`)
    .bind(quoteId, user.id)
    .first();
  if (!quote) return c.json({ error: 'Quote not found' }, 404);
  return c.json({ quote });
});
