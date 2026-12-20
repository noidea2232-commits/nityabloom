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

async function loginAs(phone: string, name?: string): Promise<{ cookie: string; token: string; user: any }> {
  const sendRes = await fetch(`${BASE_URL}/api/v1/auth/otp/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, name })
  });
  assert.equal(sendRes.status, 200);
  const sendData = (await sendRes.json()) as { dev_otp?: string };
  assert.ok(sendData.dev_otp, 'Expected dev_otp in local dev mode');

  const verifyRes = await fetch(`${BASE_URL}/api/v1/auth/otp/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, otp: sendData.dev_otp, name })
  });
  assert.equal(verifyRes.status, 200);
  const setCookie = verifyRes.headers.get('set-cookie') || '';
  assert.ok(setCookie.includes('nb_session='), 'Expected nb_session cookie');
  assert.ok(setCookie.includes('HttpOnly'), 'Expected HttpOnly flag');
  assert.ok(setCookie.includes('Max-Age=5184000'), 'Expected 60-day Max-Age');

  const cookie = setCookie.split(';')[0];
  const verifyData = (await verifyRes.json()) as { token: string; user: any };
  return { cookie, token: verifyData.token, user: verifyData.user };
}

before(async () => {
  execSync('npx wrangler d1 execute nityabloom-db --local --file=./schema.sql', { stdio: 'ignore' });
  wranglerProc = spawn('npx', ['wrangler', 'dev', '--port', String(PORT)], {
    shell: true,
    stdio: 'ignore',
    detached: false
  });

  const deadline = Date.now() + 30000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/health`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // poll
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(ready, 'Wrangler local dev server did not become ready');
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
      // ignore
    }
  }
});

let customerCookie = '';
let adminCookie = '';
let createdOrderId = '';

test('1. Auth OTP send/verify, 60-day session & same-number deduplication', async () => {
  const first = await loginAs('9845011199', 'V1 Customer');
  customerCookie = first.cookie;
  assert.equal(first.user.phone, '+919845011199');

  const rows = runD1Sql(`SELECT COUNT(*) AS cnt FROM users WHERE phone = '+919845011199'`);
  assert.equal(rows[0].cnt, 1);

  const meRes = await fetch(`${BASE_URL}/api/v1/auth/me`, { headers: { Cookie: customerCookie } });
  assert.equal(meRes.status, 200);
  const meData = (await meRes.json()) as { user: { name: string } };
  assert.equal(meData.user.name, 'V1 Customer');

  // Direct / demo entry when WhatsApp API is not configured
  const demoRes = await fetch(`${BASE_URL}/api/v1/auth/demo-entry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '9845011199', name: 'V1 Customer' })
  });
  assert.equal(demoRes.status, 200);
  const demoCookie = demoRes.headers.get('set-cookie') || '';
  assert.ok(demoCookie.includes('nb_session='), 'Direct entry must issue real session cookie');
  const demoData = (await demoRes.json()) as { directEntry: boolean };
  assert.equal(demoData.directEntry, true);
});

test('2. Zone geofence, persistent cart, PhonePe init & X-VERIFY webhook', async () => {
  const badZoneRes = await fetch(`${BASE_URL}/api/v1/user/zone`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: customerCookie },
    body: JSON.stringify({ lat: 28.6139, lng: 77.2090, line1: 'Delhi', zoneId: 1 })
  });
  assert.equal(badZoneRes.status, 400);

  const okZoneRes = await fetch(`${BASE_URL}/api/v1/user/zone`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: customerCookie },
    body: JSON.stringify({ lat: 12.9718, lng: 77.6412, line1: '12th Main Indiranagar', zoneId: 1 })
  });
  assert.equal(okZoneRes.status, 200);

  const cartPutRes = await fetch(`${BASE_URL}/api/v1/cart`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: customerCookie },
    body: JSON.stringify({ portal: 'home', items: { 'home:jasmine': { id: 'home:jasmine', qty: 2 } } })
  });
  assert.equal(cartPutRes.status, 200);

  const initRes = await fetch(`${BASE_URL}/api/v1/checkout/phonepe-init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: customerCookie },
    body: JSON.stringify({
      portal: 'home',
      zoneId: 'z1',
      slotId: 's1',
      addressText: '12th Main Indiranagar, Bengaluru 560038',
      customerLat: 12.9718,
      customerLng: 77.6412,
      items: [{ id: 'home:jasmine', packKey: '1m String', qty: 2 }]
    })
  });
  assert.equal(initRes.status, 200);
  const initData = (await initRes.json()) as { orderId: string; total_paise: number };
  assert.match(initData.orderId, /^NB-\d{8}-[A-Z0-9]{4,}$/);
  assert.equal(initData.total_paise, 2 * 12000 + 2900);
  createdOrderId = initData.orderId;

  const webhookPayload = {
    success: true,
    code: 'PAYMENT_SUCCESS',
    data: { merchantTransactionId: createdOrderId, transactionId: 'PP-V1-88001', amount: initData.total_paise }
  };
  const b64 = Buffer.from(JSON.stringify(webhookPayload), 'utf8').toString('base64');

  const badSig = await fetch(`${BASE_URL}/api/v1/webhooks/phonepe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-VERIFY': 'bad###1' },
    body: JSON.stringify({ response: b64 })
  });
  assert.equal(badSig.status, 401);

  const validXVerify = `${await sha256Hex(`${b64}${SALT_KEY}`)}###${SALT_INDEX}`;
  const okHook = await fetch(`${BASE_URL}/api/v1/webhooks/phonepe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-VERIFY': validXVerify },
    body: JSON.stringify({ response: b64 })
  });
  assert.equal(okHook.status, 200);

  const ordRes = await fetch(`${BASE_URL}/api/v1/orders/${createdOrderId}`, {
    headers: { Cookie: customerCookie }
  });
  assert.equal(ordRes.status, 200);
  const ordData = (await ordRes.json()) as { order: { payment_status: string; delivery_otp: string } };
  assert.equal(ordData.order.payment_status, 'Paid');
  assert.match(ordData.order.delivery_otp, /^\d{4}$/);
});

test('3. Rider duty, accept, GPS Durable Object, OTP isolation & handover', async () => {
  const admin = await loginAs('+919900111222', 'NityaBloom Admin');
  adminCookie = admin.cookie;
  const assignRes = await fetch(`${BASE_URL}/api/v1/admin/orders/${createdOrderId}/assign-rider`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ riderId: 'r1' })
  });
  assert.equal(assignRes.status, 200);

  const rider = await loginAs('+919845511209', 'Manjunath K.');
  const riderOrdersRes = await fetch(`${BASE_URL}/api/v1/rider/orders?status=assigned`, {
    headers: { Authorization: `Bearer ${rider.token}` }
  });
  assert.equal(riderOrdersRes.status, 200);
  const riderOrdersData = (await riderOrdersRes.json()) as { orders: Array<Record<string, unknown>> };
  const target = riderOrdersData.orders.find((o) => o.id === createdOrderId)!;
  assert.ok(target, 'Assigned order should appear in rider queue');
  assert.equal(target.delivery_otp, undefined, 'Rider API must NEVER leak delivery_otp');

  const acceptRes = await fetch(`${BASE_URL}/api/v1/rider/orders/${createdOrderId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${rider.token}` }
  });
  assert.equal(acceptRes.status, 200);

  const gpsRes = await fetch(`${BASE_URL}/api/v1/rider/orders/${createdOrderId}/location`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rider.token}` },
    body: JSON.stringify({ lat: 12.9752, lng: 77.6384, heading: 90, speed: 24 })
  });
  assert.equal(gpsRes.status, 200);

  // Second GPS ping further along route -> verify tracking reflects latest position
  const gpsRes2 = await fetch(`${BASE_URL}/api/v1/rider/orders/${createdOrderId}/location`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rider.token}` },
    body: JSON.stringify({ lat: 12.9731, lng: 77.6401, heading: 85, speed: 22 })
  });
  assert.equal(gpsRes2.status, 200);

  const trackRes = await fetch(`${BASE_URL}/api/v1/orders/${createdOrderId}/track`, {
    headers: { Cookie: customerCookie }
  });
  assert.equal(trackRes.status, 200);
  const trackData = (await trackRes.json()) as { lat: number; lng: number; status_badge: string; etaMin: number };
  assert.equal(trackData.lat, 12.9731);
  assert.equal(trackData.lng, 77.6401);
  assert.ok(trackData.etaMin >= 1);

  // Fetch customer OTP to verify handover
  const custOrdRes = await fetch(`${BASE_URL}/api/v1/orders/${createdOrderId}`, {
    headers: { Cookie: customerCookie }
  });
  const custOrd = (await custOrdRes.json()) as { order: { delivery_otp: string } };
  const exactOtp = custOrd.order.delivery_otp;

  const wrongRes = await fetch(`${BASE_URL}/api/v1/rider/orders/${createdOrderId}/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rider.token}` },
    body: JSON.stringify({ enteredOtp: exactOtp === '0000' ? '1111' : '0000' })
  });
  assert.equal(wrongRes.status, 400);

  const okHandover = await fetch(`${BASE_URL}/api/v1/rider/orders/${createdOrderId}/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rider.token}` },
    body: JSON.stringify({ enteredOtp: exactOtp })
  });
  assert.equal(okHandover.status, 200);

  const trackAfter = await (await fetch(`${BASE_URL}/api/v1/orders/${createdOrderId}/track`, {
    headers: { Cookie: customerCookie }
  })).json() as {
    status_badge: string;
    lat: null;
  };
  assert.equal(trackAfter.status_badge, 'Delivered');
  assert.equal(trackAfter.lat, null);
});

test('4. Admin catalog publish & pricing update persists in D1 & invalidates KV', async () => {
  const priceRes = await fetch(`${BASE_URL}/api/v1/admin/pricing/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({
      portal: 'home',
      rates: [{ clientId: 'home:jasmine', packMatch: '1 m', today: 135 }]
    })
  });
  assert.equal(priceRes.status, 200);

  const catRes = await fetch(`${BASE_URL}/api/v1/catalog?portal=home`);
  assert.equal(catRes.status, 200);
  const catData = (await catRes.json()) as { items: Array<{ id: string; packs: Array<{ price: number }> }> };
  const jasmine = catData.items.find((i) => i.id === 'home:jasmine')!;
  assert.equal(jasmine.packs[0].price, 135);
});

test('5. OWASP Security Regression: Auth/IDOR, OTP secrecy, webhook replay, validation & headers', async () => {
  // Public config endpoint exposes only non-secret Google Maps key
  const cfgRes = await fetch(`${BASE_URL}/api/v1/config`);
  assert.equal(cfgRes.status, 200);
  const cfgData = (await cfgRes.json()) as { googleMapsApiKey: string | null };
  assert.ok('googleMapsApiKey' in cfgData);

  // Security headers present on API responses
  const healthRes = await fetch(`${BASE_URL}/api/v1/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(healthRes.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(healthRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(healthRes.headers.get('permissions-policy'), 'geolocation=(self)');

  // Unauthenticated access -> 401
  assert.equal((await fetch(`${BASE_URL}/api/v1/orders`)).status, 401);
  assert.equal((await fetch(`${BASE_URL}/api/v1/orders/${createdOrderId}/track`)).status, 401);
  assert.equal((await fetch(`${BASE_URL}/api/v1/admin/orders`)).status, 401);

  // Cross-user IDOR -> 403
  const other = await loginAs('9845022288', 'Other Customer');
  assert.equal((await fetch(`${BASE_URL}/api/v1/orders/${createdOrderId}`, { headers: { Cookie: other.cookie } })).status, 403);
  assert.equal((await fetch(`${BASE_URL}/api/v1/orders/${createdOrderId}/track`, { headers: { Cookie: other.cookie } })).status, 403);
  assert.equal((await fetch(`${BASE_URL}/api/v1/admin/orders`, { headers: { Cookie: other.cookie } })).status, 403);

  // Admin order list masks delivery_otp
  const adminOrdersRes = await fetch(`${BASE_URL}/api/v1/admin/orders`, { headers: { Cookie: adminCookie } });
  assert.equal(adminOrdersRes.status, 200);
  const adminOrdersData = (await adminOrdersRes.json()) as { orders: Array<Record<string, unknown>> };
  const target = adminOrdersData.orders.find((o) => o.id === createdOrderId);
  assert.ok(target);
  assert.equal(target.delivery_otp, undefined, 'Admin list must mask delivery_otp');

  // Invalid phone & invalid status -> 400
  const badPhoneRes = await fetch(`${BASE_URL}/api/v1/auth/otp/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '123' })
  });
  assert.equal(badPhoneRes.status, 400);

  const badStatusRes = await fetch(`${BASE_URL}/api/v1/admin/orders/${createdOrderId}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
    body: JSON.stringify({ status_badge: 'HackedStatus' })
  });
  assert.equal(badStatusRes.status, 400);

  // Duplicate PhonePe webhook replay -> 200 duplicate: true
  const replayPayload = {
    success: true,
    code: 'PAYMENT_SUCCESS',
    data: { merchantTransactionId: createdOrderId, transactionId: 'PP-V1-88001', amount: 2 * 12000 + 2900 }
  };
  const b64 = Buffer.from(JSON.stringify(replayPayload), 'utf8').toString('base64');
  const validXVerify = `${await sha256Hex(`${b64}${SALT_KEY}`)}###${SALT_INDEX}`;
  const replayRes = await fetch(`${BASE_URL}/api/v1/webhooks/phonepe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-VERIFY': validXVerify },
    body: JSON.stringify({ response: b64 })
  });
  assert.equal(replayRes.status, 200);
  const replayData = (await replayRes.json()) as { duplicate: boolean };
  assert.equal(replayData.duplicate, true);
});

test('6. Admin Dashboard End-to-End: Role Auth, D1 Admin Endpoints, Zones 1-5 & Static Screens', async () => {
  // Admin sign-in via demo-entry with ADMIN_PHONES number
  const demoAdminRes = await fetch(`${BASE_URL}/api/v1/auth/demo-entry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: '+919900111222', name: 'NityaBloom Admin' })
  });
  assert.equal(demoAdminRes.status, 200);
  const demoAdminData = (await demoAdminRes.json()) as { user: { role: string } };
  assert.equal(demoAdminData.user.role, 'admin');
  const setCookie = demoAdminRes.headers.get('set-cookie') || '';
  const freshAdminCookie = setCookie.split(';')[0];
  assert.ok(freshAdminCookie.includes('nb_session='));

  // All admin endpoints return 200 for authenticated admin
  const adminEndpoints = [
    '/api/v1/admin/orders',
    '/api/v1/admin/catalog',
    '/api/v1/admin/quotes',
    '/api/v1/admin/riders',
    '/api/v1/admin/customers'
  ];
  for (const ep of adminEndpoints) {
    const res = await fetch(`${BASE_URL}${ep}`, { headers: { Cookie: freshAdminCookie } });
    assert.equal(res.status, 200, `${ep} should return 200 for admin`);
  }

  // Zones 1-5 match Malur, Chikka Tirupathi, Varthur, Yeshwanthpur, Jayanagar & JP Nagar
  const zRes = await fetch(`${BASE_URL}/api/v1/zones?portal=home`);
  assert.equal(zRes.status, 200);
  const zData = (await zRes.json()) as { zones: Array<{ name: string; areas: string }> };
  const expectedAreas = ['Malur', 'Chikka Tirupathi', 'Varthur', 'Yeshwanthpur', 'Jayanagar & JP Nagar'];
  for (const area of expectedAreas) {
    assert.ok(zData.zones.some((z) => `${z.name} ${z.areas}`.includes(area)), `Zones should include ${area}`);
  }

  // Admin HTML screens, portal entry, and state auth gate load cleanly
  const [idxRes, portalRes, adminOrdHtmlRes, stateJsRes] = await Promise.all([
    fetch(`${BASE_URL}/`),
    fetch(`${BASE_URL}/stitch_ntiyabloom_2.0/nityabloom_choose_portal/code.html`),
    fetch(`${BASE_URL}/stitch_ntiyabloom_2.0/nityabloom_admin_orders/code.html`),
    fetch(`${BASE_URL}/shared/nityabloom-state.js`)
  ]);
  assert.equal(idxRes.status, 200);
  assert.equal(portalRes.status, 200);
  assert.equal(adminOrdHtmlRes.status, 200);
  assert.equal(stateJsRes.status, 200);

  const idxHtml = await idxRes.text();
  const portalHtml = await portalRes.text();
  const stateJs = await stateJsRes.text();
  assert.ok(idxHtml.includes('nityabloom_admin_orders'));
  assert.ok(portalHtml.includes('admin-portal-entry'));
  assert.ok(stateJs.includes('renderAdminAuthGate'));

  // SPA passthrough routes /admin, /admin/catalog, /track/:orderId
  for (const spaPath of ['/admin', '/admin/catalog', '/track/NB-TEST']) {
    const spaRes = await fetch(`${BASE_URL}${spaPath}`);
    assert.equal(spaRes.status, 200, `${spaPath} should serve index.html`);
    const spaHtml = await spaRes.text();
    assert.ok(spaHtml.includes('nityabloom_admin_orders'), `${spaPath} should return SPA shell`);
  }

  // Portal set + logout resets active_portal to NULL
  const cust = await loginAs('9845099887', 'Logout Test');
  const setP = await fetch(`${BASE_URL}/api/v1/user/portal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cust.cookie },
    body: JSON.stringify({ portal: 'hotel' })
  });
  assert.equal(setP.status, 200);
  const logoutRes = await fetch(`${BASE_URL}/api/v1/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cust.cookie }
  });
  assert.equal(logoutRes.status, 200);
  const meAfterLogout = await fetch(`${BASE_URL}/api/v1/auth/me`, { headers: { Cookie: cust.cookie } });
  assert.equal(meAfterLogout.status, 401);
  const custRe = await loginAs('9845099887', 'Logout Test');
  const meRe = await fetch(`${BASE_URL}/api/v1/auth/me`, { headers: { Cookie: custRe.cookie } });
  assert.equal(meRe.status, 200);
  const meReData = (await meRe.json()) as { user: { active_portal: string | null } };
  assert.equal(meReData.user.active_portal, null, 'logout should reset active_portal to NULL');
});
