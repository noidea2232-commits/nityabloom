import { Hono, type Context } from 'hono';
import { generateFourDigitOtp, generateRandomToken, sha256Hex } from '../lib/crypto';
import {
  checkPhonePeStatus,
  computePhonePeXVerify,
  decodeBase64Utf8,
  encodeBase64Utf8,
  initiatePhonePePayment,
  verifyPhonePeXVerify
} from '../lib/phonepe';
import { requireAuth } from '../lib/session';
import { sendOrderConfirmedWhatsApp } from '../lib/whatsapp';
import type { AppVariables, Env } from '../types';

export const paymentRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

interface PaymentRow {
  id: number;
  order_id: number | null;
  quotation_id: number | null;
  merchant_txn_id: string;
  amount_paise: number;
  status: string;
}

async function applyPaymentOutcome(
  env: Env,
  originUrl: string,
  payment: PaymentRow,
  params: {
    code: string;
    providerTxnId: string | null;
    amountPaise: number | null;
    rawJson: string;
  }
): Promise<{ ok: boolean; status: string; duplicate?: boolean; error?: string }> {
  const idempotencyKey = `phonepe:${payment.merchant_txn_id}:${params.code}`;

  try {
    await env.DB.prepare(
      `INSERT INTO webhook_events (provider, event_id, idempotency_key, event_type, payload_json, processed_at)
       VALUES ('phonepe', ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
    )
      .bind(payment.merchant_txn_id, idempotencyKey, params.code, params.rawJson)
      .run();
  } catch {
    // UNIQUE constraint on idempotency_key -> already processed
    return { ok: true, status: payment.status, duplicate: true };
  }

  if (params.code === 'PAYMENT_SUCCESS') {
    if (params.amountPaise !== null && params.amountPaise !== payment.amount_paise) {
      await env.DB.prepare(
        `UPDATE payments SET status = 'failed', raw_response_json = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      )
        .bind(params.rawJson, payment.id)
        .run();
      return { ok: false, status: 'failed', error: 'Amount mismatch' };
    }

    await env.DB.prepare(
      `UPDATE payments
       SET status = 'completed', provider_txn_id = ?, raw_response_json = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`
    )
      .bind(params.providerTxnId, params.rawJson, payment.id)
      .run();

    if (payment.order_id) {
      const order = await env.DB.prepare(
        `SELECT o.id, o.order_number, o.user_id, u.phone_e164
         FROM orders o
         JOIN users u ON u.id = o.user_id
         WHERE o.id = ?`
      )
        .bind(payment.order_id)
        .first<{ id: number; order_number: string; user_id: number; phone_e164: string }>();

      if (order) {
        await env.DB.prepare(
          `UPDATE orders
           SET payment_status = 'paid', status = 'paid', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`
        )
          .bind(order.id)
          .run();

        await env.DB.prepare(
          `INSERT INTO order_events (order_id, event_type, actor_type, actor_id, payload_json)
           VALUES (?, 'payment_completed', 'webhook', ?, ?)`
        )
          .bind(
            order.id,
            params.providerTxnId || payment.merchant_txn_id,
            JSON.stringify({ merchant_txn_id: payment.merchant_txn_id, amount_paise: payment.amount_paise })
          )
          .run();

        // Ensure delivery_tracking exists and issue fresh 4-digit doorstep OTP for WhatsApp confirmation
        const deliveryOtp = generateFourDigitOtp();
        const otpHash = await sha256Hex(`${order.order_number}:${deliveryOtp}:${env.SESSION_SECRET || 'nb-default'}`);
        const existingTrack = await env.DB.prepare(`SELECT tracking_token FROM delivery_tracking WHERE order_id = ?`)
          .bind(order.id)
          .first<{ tracking_token: string }>();

        let trackingToken: string;
        if (existingTrack) {
          trackingToken = existingTrack.tracking_token;
          await env.DB.prepare(`UPDATE delivery_tracking SET otp_hash = ? WHERE order_id = ?`)
            .bind(otpHash, order.id)
            .run();
        } else {
          trackingToken = generateRandomToken(32);
          await env.DB.prepare(
            `INSERT INTO delivery_tracking (order_id, tracking_token, otp_hash, gps_locked) VALUES (?, ?, ?, 0)`
          )
            .bind(order.id, trackingToken, otpHash)
            .run();
        }

        const trackingUrl = `${originUrl}/track/${trackingToken}`;
        await sendOrderConfirmedWhatsApp(env, env.DB, {
          userId: order.user_id,
          phoneE164: order.phone_e164,
          orderNumber: order.order_number,
          trackingUrl,
          deliveryOtp
        });
      }
    }

    if (payment.quotation_id) {
      await env.DB.prepare(
        `UPDATE quotations SET status = 'paid', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      )
        .bind(payment.quotation_id)
        .run();
    }

    return { ok: true, status: 'completed' };
  }

  // Non-success outcome
  await env.DB.prepare(
    `UPDATE payments
     SET status = 'failed', provider_txn_id = ?, raw_response_json = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`
  )
    .bind(params.providerTxnId, params.rawJson, payment.id)
    .run();

  if (payment.order_id) {
    await env.DB.prepare(
      `UPDATE orders SET payment_status = 'failed', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    )
      .bind(payment.order_id)
      .run();
  }

  return { ok: true, status: 'failed' };
}

paymentRoutes.post('/phonepe/initiate', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json<{ order_number?: string; quote_number?: string }>().catch(() => ({} as { order_number?: string; quote_number?: string }));

  let orderId: number | null = null;
  let quotationId: number | null = null;
  let amountPaise = 0;

  if (body.order_number) {
    const order = await c.env.DB.prepare(
      `SELECT id, total_paise, payment_status FROM orders WHERE order_number = ? AND user_id = ?`
    )
      .bind(body.order_number, user.id)
      .first<{ id: number; total_paise: number; payment_status: string }>();

    if (!order) return c.json({ error: 'Order not found' }, 404);
    if (order.payment_status === 'paid') return c.json({ error: 'Order is already paid' }, 400);
    orderId = order.id;
    amountPaise = order.total_paise;
  } else if (body.quote_number) {
    const quote = await c.env.DB.prepare(
      `SELECT id, total_paise, status FROM quotations WHERE quote_number = ? AND user_id = ?`
    )
      .bind(body.quote_number, user.id)
      .first<{ id: number; total_paise: number; status: string }>();

    if (!quote) return c.json({ error: 'Quotation not found' }, 404);
    if (quote.status !== 'approved' && quote.status !== 'quoted') {
      return c.json({ error: `Quotation cannot be paid in status '${quote.status}'` }, 400);
    }
    quotationId = quote.id;
    amountPaise = quote.total_paise;
  } else {
    return c.json({ error: 'order_number or quote_number is required' }, 400);
  }

  if (amountPaise <= 0) {
    return c.json({ error: 'Payment amount must be greater than zero' }, 400);
  }

  const merchantTxnId = `NBPP-${Date.now()}-${generateRandomToken(6)}`;

  await c.env.DB.prepare(
    `INSERT INTO payments (order_id, quotation_id, provider, merchant_txn_id, amount_paise, status)
     VALUES (?, ?, 'phonepe', ?, ?, 'initiated')`
  )
    .bind(orderId, quotationId, merchantTxnId, amountPaise)
    .run();

  const initRes = await initiatePhonePePayment(c.env, {
    merchantTransactionId: merchantTxnId,
    merchantUserId: `NBUSER-${user.id}`,
    amountPaise,
    mobileNumber: user.phone_e164
  });

  if (!initRes.ok) {
    return c.json({ error: initRes.error }, 502);
  }

  return c.json({
    ok: true,
    merchant_txn_id: merchantTxnId,
    amount_paise: amountPaise,
    redirect_url: initRes.redirect_url,
    mock: initRes.mock
  });
});

async function handlePhonePeWebhook(c: Context<{ Bindings: Env; Variables: AppVariables }>) {
  const xVerify = c.req.header('x-verify') || c.req.header('X-VERIFY');
  const body = await c.req.json<{ response?: string }>().catch(() => ({} as { response?: string }));

  if (!body.response) {
    return c.json({ error: 'Missing response payload' }, 400);
  }

  const saltKey = c.env.PHONEPE_SALT_KEY || '';
  const saltIndex = c.env.PHONEPE_SALT_INDEX || '1';
  const validSig = await verifyPhonePeXVerify(body.response, xVerify, saltKey, saltIndex);
  if (!validSig) {
    return c.json({ error: 'Invalid X-VERIFY signature' }, 401);
  }

  let decodedJson = '';
  let decoded: {
    code?: string;
    data?: {
      merchantTransactionId?: string;
      transactionId?: string;
      amount?: number;
    };
  };
  try {
    decodedJson = decodeBase64Utf8(body.response);
    decoded = JSON.parse(decodedJson);
  } catch {
    return c.json({ error: 'Malformed base64 response' }, 400);
  }

  const merchantTxnId = decoded.data?.merchantTransactionId;
  const code = decoded.code || 'PAYMENT_ERROR';
  if (!merchantTxnId) {
    return c.json({ error: 'Missing merchantTransactionId' }, 400);
  }

  const payment = await c.env.DB.prepare(
    `SELECT id, order_id, quotation_id, merchant_txn_id, amount_paise, status
     FROM payments WHERE merchant_txn_id = ?`
  )
    .bind(merchantTxnId)
    .first<PaymentRow>();

  if (!payment) {
    return c.json({ error: 'Payment record not found' }, 404);
  }

  const origin = new URL(c.req.url).origin;
  const outcome = await applyPaymentOutcome(c.env, origin, payment, {
    code,
    providerTxnId: decoded.data?.transactionId || null,
    amountPaise: typeof decoded.data?.amount === 'number' ? decoded.data.amount : null,
    rawJson: decodedJson
  });

  if (!outcome.ok) {
    return c.json({ error: outcome.error }, 400);
  }

  return c.json({ ok: true, status: outcome.status, duplicate: outcome.duplicate ?? false });
}

paymentRoutes.post('/phonepe/webhook', handlePhonePeWebhook);
paymentRoutes.post('/phonepe-hook', handlePhonePeWebhook);

paymentRoutes.get('/status/:merchantTxnId', requireAuth, async (c) => {
  const user = c.get('user')!;
  const merchantTxnId = c.req.param('merchantTxnId');

  const payment = await c.env.DB.prepare(
    `SELECT p.*, o.user_id AS order_user_id, q.user_id AS quote_user_id
     FROM payments p
     LEFT JOIN orders o ON o.id = p.order_id
     LEFT JOIN quotations q ON q.id = p.quotation_id
     WHERE p.merchant_txn_id = ?`
  )
    .bind(merchantTxnId)
    .first<PaymentRow & { order_user_id: number | null; quote_user_id: number | null }>();

  if (!payment) return c.json({ error: 'Payment not found' }, 404);
  if (payment.order_user_id !== user.id && payment.quote_user_id !== user.id && user.role !== 'admin') {
    return c.json({ error: 'Forbidden' }, 403);
  }

  if (payment.status === 'initiated' || payment.status === 'pending') {
    const remote = await checkPhonePeStatus(c.env, merchantTxnId);
    if (remote && remote.code) {
      const origin = new URL(c.req.url).origin;
      await applyPaymentOutcome(c.env, origin, payment, {
        code: remote.code,
        providerTxnId: remote.data?.transactionId || null,
        amountPaise: typeof remote.data?.amount === 'number' ? remote.data.amount : null,
        rawJson: JSON.stringify(remote)
      });
    }
  }

  const updated = await c.env.DB.prepare(
    `SELECT merchant_txn_id, provider_txn_id, amount_paise, status, updated_at FROM payments WHERE id = ?`
  )
    .bind(payment.id)
    .first();

  return c.json({ payment: updated });
});

paymentRoutes.post('/mock-complete', async (c) => {
  if (c.env.ENVIRONMENT !== 'development') {
    return c.json({ error: 'Not available outside development' }, 404);
  }

  const body = await c.req.json<{ merchant_txn_id?: string; code?: string }>().catch(() => ({} as { merchant_txn_id?: string; code?: string }));
  const merchantTxnId = body.merchant_txn_id || c.req.query('txn') || '';
  if (!merchantTxnId) return c.json({ error: 'merchant_txn_id is required' }, 400);

  const payment = await c.env.DB.prepare(
    `SELECT id, order_id, quotation_id, merchant_txn_id, amount_paise, status
     FROM payments WHERE merchant_txn_id = ?`
  )
    .bind(merchantTxnId)
    .first<PaymentRow>();
  if (!payment) return c.json({ error: 'Payment not found' }, 404);

  const code = body.code || 'PAYMENT_SUCCESS';
  const mockPayload = {
    success: code === 'PAYMENT_SUCCESS',
    code,
    data: {
      merchantId: c.env.PHONEPE_MERCHANT_ID || 'PGTESTPAYUAT',
      merchantTransactionId: merchantTxnId,
      transactionId: `MOCK-PP-${Date.now()}`,
      amount: payment.amount_paise
    }
  };
  const b64 = encodeBase64Utf8(JSON.stringify(mockPayload));
  const xVerify = await computePhonePeXVerify(b64, c.env.PHONEPE_SALT_KEY || '', c.env.PHONEPE_SALT_INDEX || '1');

  const origin = new URL(c.req.url).origin;
  const outcome = await applyPaymentOutcome(c.env, origin, payment, {
    code,
    providerTxnId: mockPayload.data.transactionId,
    amountPaise: payment.amount_paise,
    rawJson: JSON.stringify({ ...mockPayload, xVerify })
  });

  return c.json({ ok: outcome.ok, status: outcome.status, duplicate: outcome.duplicate ?? false });
});
