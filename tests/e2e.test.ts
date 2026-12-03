import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execSync, type ChildProcess } from 'node:child_process';

const PORT = 8799;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SALT_KEY = '099eb0cd-02cf-4e2a-8aca-3e6c6aff0399';
const SALT_INDEX = '1';

let wranglerProc: ChildProcess | null = null;

function runD1Sql(sql: string): any[] {
  const escaped = sql.replace(/"/g, '\\"').replace(/\s+/g, ' ').trim();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const out = execSync(
        `npx wrangler d1 execute nityabloom-db --local --json --command="${escaped}"`,
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
      );
      const parsed = JSON.parse(out);
      return parsed[0]?.results ?? [];
    } catch (err) {
      if (attempt === 2) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
  return [];
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function loginAs(phone: string, fullName?: string): Promise<{ cookie: string; verifyData: any }> {
  const sendRes = await fetch(`${BASE_URL}/api/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, full_name: fullName })
  });
  assert.equal(sendRes.status, 200);
  const sendData = (await sendRes.json()) as { dev_otp?: string };
  assert.ok(sendData.dev_otp, 'Expected dev_otp in local dev mode');

  const verifyRes = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, otp: sendData.dev_otp, full_name: fullName })
  });
  assert.equal(verifyRes.status, 200);
  const setCookie = verifyRes.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('nb_session='), 'Expected nb_session cookie');
  assert.ok(setCookie.includes('HttpOnly'), 'Expected HttpOnly flag');
  assert.ok(setCookie.includes('Max-Age=5184000'), 'Expected 60-day Max-Age=5184000');

  const cookie = setCookie.split(';')[0];
  const verifyData = await verifyRes.json();
  return { cookie, verifyData };
}

before(async () => {
  // Ensure schema exists first (handles fresh database_id), then reset transient tables
  execSync('npx wrangler d1 execute nityabloom-db --local --file=./schema.sql', { stdio: 'ignore' });
  runD1Sql(
    `DELETE FROM notifications; DELETE FROM webhook_events; DELETE FROM payments;
     DELETE FROM delivery_tracking; DELETE FROM order_events; DELETE FROM order_items;
     DELETE FROM orders; DELETE FROM quotations; DELETE FROM sessions; DELETE FROM otp_challenges;
     DELETE FROM users WHERE phone_e164 = '+919845011199';`
  );

  wranglerProc = spawn('npx', ['wrangler', 'dev', '--port', String(PORT)], {
    shell: true,
    stdio: 'ignore',
    detached: false
  });

  // Wait for /api/health
  const deadline = Date.now() + 30000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(ready, 'Wrangler local dev server did not become ready in time');
});

after(() => {
  if (wranglerProc && wranglerProc.pid) {
    try {
      if (process.platform === 'win32') {
        execSync(`taskkill /pid ${wranglerProc.pid} /T /F`, { stdio: 'ignore' });
      } else {
        wranglerProc.kill('SIGKILL');
      }
    } catch {
      // ignore if already exited
    }
  }
});

let customerCookie = '';
let createdOrderNumber = '';
let createdTrackingToken = '';
let merchantTxnId = '';

test('1. WhatsApp OTP & 60-day same-number deduplication', async () => {
  const first = await loginAs('9845011199', 'E2E Customer');
  customerCookie = first.cookie;
  assert.equal(first.verifyData.user.phone_e164, '+919845011199');

  // Re-login with different formatting of the same Indian number
  const second = await loginAs('09845011199', 'E2E Customer Updated');
  customerCookie = second.cookie;
  assert.equal(second.verifyData.user.phone_e164, '+919845011199');

  const rows = runD1Sql(`SELECT COUNT(*) AS cnt FROM users WHERE phone_e164 = '+919845011199'`);
  assert.equal(rows[0].cnt, 1, 'Same +91XXXXXXXXXX number must not create duplicate users');

  const meRes = await fetch(`${BASE_URL}/api/auth/me`, { headers: { Cookie: customerCookie } });
  assert.equal(meRes.status, 200);
  const meData = (await meRes.json()) as { user: { full_name: string } };
  assert.equal(meData.user.full_name, 'E2E Customer Updated');
});

test('2. Dynamic pricing, pincode enforcement & server-side order creation', async () => {
  const [z1Res, z4Res, hotelRes] = await Promise.all([
    fetch(`${BASE_URL}/api/catalog?mode=home&zone_id=1`),
    fetch(`${BASE_URL}/api/catalog?mode=home&zone_id=4`),
    fetch(`${BASE_URL}/api/catalog?mode=hotel&zone_id=1`)
  ]);
  const z1 = (await z1Res.json()) as { items: Array<{ slug: string; price_paise: number }> };
  const z4 = (await z4Res.json()) as { items: Array<{ slug: string; price_paise: number }> };
  const hotel = (await hotelRes.json()) as { items: Array<{ slug: string; price_paise: number }> };

  const j1 = z1.items.find((i) => i.slug === 'home:jasmine')!;
  const j4 = z4.items.find((i) => i.slug === 'home:jasmine')!;
  assert.ok(j4.price_paise > j1.price_paise, 'Zone 4 (+5%) should be priced higher than Zone 1');
  assert.ok(hotel.items.some((i) => i.slug === 'hotel:onion'), 'Hotel mode should return bulk items');

  const badPinRes = await fetch(`${BASE_URL}/api/zones/check-pincode`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pincode: '110001' })
  });
  const badPin = (await badPinRes.json()) as { serviceable: boolean };
  assert.equal(badPin.serviceable, false);

  const badOrderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: customerCookie },
    body: JSON.stringify({
      category_mode: 'home',
      slot_id: 1,
      pincode: '110001',
      items: [{ slug: 'home:jasmine', qty: 1 }]
    })
  });
  assert.equal(badOrderRes.status, 400);

  const orderRes = await fetch(`${BASE_URL}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: customerCookie },
    body: JSON.stringify({
      category_mode: 'home',
      zone_id: 1,
      slot_id: 1,
      pincode: '560038',
      delivery_address: { line1: '42 Indiranagar', pincode: '560038' },
      items: [{ slug: 'home:jasmine', qty: 2 }]
    })
  });
  assert.equal(orderRes.status, 201);
  const orderData = (await orderRes.json()) as { order: { order_number: string; total_paise: number; tracking_token: string } };
  assert.match(orderData.order.order_number, /^NB-\d{8}-[A-Z0-9]{4,}$/);
  assert.equal(orderData.order.total_paise, 2 * 12000 + 2900);
  createdOrderNumber = orderData.order.order_number;
  createdTrackingToken = orderData.order.tracking_token;
});

test('3. PhonePe webhook X-VERIFY signature & idempotency', async () => {
  const initRes = await fetch(`${BASE_URL}/api/payments/phonepe/initiate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: customerCookie },
    body: JSON.stringify({ order_number: createdOrderNumber })
  });
  assert.equal(initRes.status, 200);
  const initData = (await initRes.json()) as { merchant_txn_id: string; amount_paise: number };
  merchantTxnId = initData.merchant_txn_id;

  const webhookPayload = {
    success: true,
    code: 'PAYMENT_SUCCESS',
    data: {
      merchantId: 'PGTESTPAYUAT',
      merchantTransactionId: merchantTxnId,
      transactionId: 'PP-E2E-99001',
      amount: initData.amount_paise
    }
  };
  const base64Response = Buffer.from(JSON.stringify(webhookPayload), 'utf8').toString('base64');

  // Invalid signature -> 401
  const badSigRes = await fetch(`${BASE_URL}/api/payments/phonepe/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-VERIFY': 'invalid###1' },
    body: JSON.stringify({ response: base64Response })
  });
  assert.equal(badSigRes.status, 401);

  // Valid signature -> 200
  const validXVerify = `${await sha256Hex(`${base64Response}${SALT_KEY}`)}###${SALT_INDEX}`;
  const okRes = await fetch(`${BASE_URL}/api/payments/phonepe/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-VERIFY': validXVerify },
    body: JSON.stringify({ response: base64Response })
  });
  assert.equal(okRes.status, 200);
  const okData = (await okRes.json()) as { ok: boolean; status: string; duplicate: boolean };
  assert.equal(okData.status, 'completed');
  assert.equal(okData.duplicate, false);

  // Replay exact same webhook -> 200 duplicate: true, no extra notifications
  const replayRes = await fetch(`${BASE_URL}/api/payments/phonepe/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-VERIFY': validXVerify },
    body: JSON.stringify({ response: base64Response })
  });
  assert.equal(replayRes.status, 200);
  const replayData = (await replayRes.json()) as { duplicate: boolean };
  assert.equal(replayData.duplicate, true);

  const notifRows = runD1Sql(
    `SELECT COUNT(*) AS cnt FROM notifications WHERE template_name = 'nityabloom_order_confirmed' AND phone_e164 = '+919845011199'`
  );
  assert.equal(notifRows[0].cnt, 1, 'Duplicate webhook must not re-send WhatsApp confirmation');
});

test('4 & 5. Admin role guard, Rider duty/GPS gating, 4-digit handover OTP & 24h expiry', async () => {
  // Non-admin blocked from /api/admin/analytics
  const unauthAdminRes = await fetch(`${BASE_URL}/api/admin/analytics`, {
    headers: { Cookie: customerCookie }
  });
  assert.equal(unauthAdminRes.status, 403);

  // Admin login & rider approval workflow
  const admin = await loginAs('+919900111222', 'NityaBloom Admin');
  const ridersRes = await fetch(`${BASE_URL}/api/admin/riders`, {
    headers: { Cookie: admin.cookie }
  });
  assert.equal(ridersRes.status, 200);

  // Suspend rider 1 -> cannot assign or go on duty
  const suspendRes = await fetch(`${BASE_URL}/api/admin/riders/1/approval`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
    body: JSON.stringify({ approval_status: 'suspended' })
  });
  assert.equal(suspendRes.status, 200);

  const assignSuspendedRes = await fetch(`${BASE_URL}/api/admin/orders/${createdOrderNumber}/assign-rider`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
    body: JSON.stringify({ rider_id: 1 })
  });
  assert.equal(assignSuspendedRes.status, 400);

  // Approve rider 1 -> assignment succeeds
  const approveRes = await fetch(`${BASE_URL}/api/admin/riders/1/approval`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
    body: JSON.stringify({ approval_status: 'approved' })
  });
  assert.equal(approveRes.status, 200);

  const analyticsRes = await fetch(`${BASE_URL}/api/admin/analytics`, {
    headers: { Cookie: admin.cookie }
  });
  assert.equal(analyticsRes.status, 200);

  const assignRes = await fetch(`${BASE_URL}/api/admin/orders/${createdOrderNumber}/assign-rider`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
    body: JSON.stringify({ rider_id: 1 })
  });
  assert.equal(assignRes.status, 200);

  // Rider login (+919845099001)
  const rider = await loginAs('+919845099001', 'Manjunath K.');

  // Rider blocked from /api/admin/*
  const riderAdminRes = await fetch(`${BASE_URL}/api/admin/analytics`, {
    headers: { Cookie: rider.cookie }
  });
  assert.equal(riderAdminRes.status, 403);

  // Off duty -> GPS rejected (403)
  await fetch(`${BASE_URL}/api/rider/duty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: rider.cookie },
    body: JSON.stringify({ is_on_duty: false })
  });
  const gpsOffRes = await fetch(`${BASE_URL}/api/rider/location`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: rider.cookie },
    body: JSON.stringify({ order_number: createdOrderNumber, lat: 12.9784, lng: 77.6408 })
  });
  assert.equal(gpsOffRes.status, 403);

  // On duty but not accepted -> GPS rejected (403)
  await fetch(`${BASE_URL}/api/rider/duty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: rider.cookie },
    body: JSON.stringify({ is_on_duty: true })
  });
  const gpsPreAcceptRes = await fetch(`${BASE_URL}/api/rider/location`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: rider.cookie },
    body: JSON.stringify({ order_number: createdOrderNumber, lat: 12.9784, lng: 77.6408 })
  });
  assert.equal(gpsPreAcceptRes.status, 403);

  // Accept trip -> GPS accepted & visible on /api/track/:token
  const acceptRes = await fetch(`${BASE_URL}/api/rider/orders/${createdOrderNumber}/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: rider.cookie },
    body: JSON.stringify({ status: 'out_for_delivery' })
  });
  assert.equal(acceptRes.status, 200);

  const gpsOkRes = await fetch(`${BASE_URL}/api/rider/location`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: rider.cookie },
    body: JSON.stringify({ order_number: createdOrderNumber, lat: 12.9784, lng: 77.6408 })
  });
  assert.equal(gpsOkRes.status, 200);

  const trackLiveRes = await fetch(`${BASE_URL}/api/track/${createdTrackingToken}`);
  assert.equal(trackLiveRes.status, 200);
  const trackLive = (await trackLiveRes.json()) as { current_lat: number; current_lng: number; gps_locked: boolean };
  assert.equal(trackLive.current_lat, 12.9784);
  assert.equal(trackLive.current_lng, 77.6408);
  assert.equal(trackLive.gps_locked, false);

  // Read exact 4-digit handover OTP from WhatsApp notification log
  const notif = runD1Sql(
    `SELECT payload_json FROM notifications WHERE template_name = 'nityabloom_order_confirmed' ORDER BY id DESC LIMIT 1`
  );
  const bodyParams = JSON.parse(notif[0].payload_json).bodyParams as string[];
  const handoverOtp = bodyParams[2];
  const wrongOtp = handoverOtp === '0000' ? '1111' : '0000';

  // Wrong OTP -> 400
  const wrongOtpRes = await fetch(`${BASE_URL}/api/rider/orders/${createdOrderNumber}/verify-handover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: rider.cookie },
    body: JSON.stringify({ otp: wrongOtp })
  });
  assert.equal(wrongOtpRes.status, 400);

  // Exact OTP -> 200, gps_locked = 1, coords wiped
  const handoverRes = await fetch(`${BASE_URL}/api/rider/orders/${createdOrderNumber}/verify-handover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: rider.cookie },
    body: JSON.stringify({ otp: handoverOtp })
  });
  assert.equal(handoverRes.status, 200);

  const trackDeliveredRes = await fetch(`${BASE_URL}/api/track/${createdTrackingToken}`);
  assert.equal(trackDeliveredRes.status, 200);
  const trackDelivered = (await trackDeliveredRes.json()) as {
    status: string;
    gps_locked: boolean;
    current_lat: null;
    current_lng: null;
    expires_at: string;
  };
  assert.equal(trackDelivered.status, 'delivered');
  assert.equal(trackDelivered.gps_locked, true);
  assert.equal(trackDelivered.current_lat, null);
  assert.equal(trackDelivered.current_lng, null);
  assert.ok(new Date(trackDelivered.expires_at).getTime() > Date.now() + 23 * 60 * 60 * 1000);

  // Simulate expired 24h tracking link -> HTTP 410
  runD1Sql(`UPDATE delivery_tracking SET expires_at = '2020-01-01T00:00:00.000Z' WHERE tracking_token = '${createdTrackingToken}'`);
  const expiredRes = await fetch(`${BASE_URL}/api/track/${createdTrackingToken}`);
  assert.equal(expiredRes.status, 410);
  const expiredData = (await expiredRes.json()) as { expired: boolean };
  assert.equal(expiredData.expired, true);
});
