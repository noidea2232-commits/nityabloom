# NityaBloom — Complete Frontend Summary & Cloudflare Backend / PhonePe / Delivery App Integration Guide

> **Target Production Stack:** Cloudflare Pages (Customer + Admin Web) + Cloudflare Workers (Hono / TypeScript API) + **Cloudflare D1** (SQLite DB) + **Cloudflare KV** (OTP, Rate Limits, Edge Cache) + **Cloudflare Durable Objects** (Live Rider GPS WebSocket Rooms) + **Cloudflare R2** (Images & Delivery Proofs) + **Cloudflare Turnstile** (Anti-Bot)  
> **Payment Gateway:** PhonePe PG v1/v2 (UPI / QR / Intent + Server-to-Server Webhook)  
> **Mobile/Delivery App:** Separate Delivery Partner App connecting to the same Cloudflare Worker API & Durable Objects

---

## 1. What Is Live in the Frontend Today

All 29 screens + unified shell (`index.html`) + `shared/nityabloom-state.js` are wired end-to-end as an interactive prototype backed by `localStorage`:

1. **Live User GPS Location Capture (`stitch_ntiyabloom_2.0/nityabloom_zone_location/code.html`)**
   - Clicking **Allow location** on the popup now calls real browser `navigator.geolocation.getCurrentPosition({ enableHighAccuracy: true })`.
   - Captures `{ lat, lng, accuracy }`, automatically matches the closest Bengaluru Zone (`Zone 1`–`Zone 5`), reverse-geocodes via OpenStreetMap Nominatim (with automatic fallback if offline/blocked), and persists coordinates inside `NityaBloomState.setZone(...)`.
   - When an order is placed at Checkout, customer `customerCoords` (`lat`, `lng`), `zone`, and full street address are saved into the generated order so the Delivery Partner App can navigate directly to the customer pin.
   - Graceful fallback is built in when the user denies location permission or chooses **Enter manually**.

2. **Order Generation, Dynamic 4-Digit Delivery OTP & Live Tracking Hook**
   - Placing an order at `HomeDeliverySlots`, `HomeCheckout`, `HomeMobileCheckout`, or `HotelCheckout` calls `NityaBloomState.addOrder(...)`, generating a unique Order ID (`NB-xxxxx` / `#NB-HC-xxxx`), initial `riderLocation` telemetry, and a 4-digit `deliveryOtp`.
   - `nityabloom_home_order_tracking_nb_10482/code.html` and `nityabloom_home_mobile_order_tracking_nb_10482/code.html` dynamically render:
     - Active `order.id` and delivery address
     - Assigned delivery partner (`order.rider`) and call button
     - Dynamic 4-digit Delivery OTP boxes (`order.deliveryOtp`)
     - Live ETA/distance pill & SVG rider pin position (`order.riderLocation.progress` / coordinates) listening to `NityaBloomState.updateRiderLocation(orderId, telemetry)`.

3. **Full Admin ↔ Client Cross-Portal Synchronization**
   - **Admin Catalog (`nityabloom_admin_catalog`)** → Draft & Publish sync (`saveCatalogDraft`, `publishCatalog`, `discardCatalogDraft`) live-updates `HomeShop`, `HomeMobileShop`, `HomeProductDetail`, and `HotelBulkShop` (prices, stock, visibility, newly added items).
   - **Admin Pricing & Slots (`nityabloom_admin_pricing_slots`)** → Rate publishing (`publishDailyRates`), zone fees, and delivery slot enable/disable toggles sync live into checkouts and catalogs.
   - **Admin Orders & Quotes/Dispatch (`nityabloom_admin_orders`, `nityabloom_admin_quotes_dispatch`)** → Live view of placed orders & custom quotes; assigning a rider or updating status (`updateOrder`, `assignRiderToOrder`, `updateQuote`) updates Customer Orders, Tracking screens, and Custom Quotation approval live.
   - **Admin Customers (`nityabloom_admin_customers`)** → Merges authenticated user + portal orders + quotes live.

4. **Strict Portal Lock & Complete Link Integrity**
   - Home, Hotel & Canteen, and Custom portals remain strictly isolated once chosen; switching requires explicit log out / portal change.
   - All 29 screens pass JS syntax checks, disk link/asset checks, and unwired-control audits.

---

## 2. How the Complete End-to-End Architecture Works on Cloudflare

```text
┌───────────────────────────┐       HTTPS / WSS        ┌────────────────────────────────────┐
│  Customer + Admin Web App │ ───────────────────────► │      Cloudflare Worker (API)       │
│    (Cloudflare Pages)     │ ◄─────────────────────── │  /api/v1/auth, /catalog, /orders   │
└───────────────────────────┘   JSON + Live WS Stream  │  /api/v1/checkout/phonepe-init     │
                                                       │  /api/v1/webhooks/phonepe          │
┌───────────────────────────┐       HTTPS / WSS        │  /api/v1/rider/*                   │
│ Separate Delivery Boy App │ ───────────────────────► ├────────────────┬───────────────────┤
│  (Android / React Native) │ ◄─────────────────────── │ Cloudflare D1  │ Cloudflare KV     │
└───────────────────────────┘   GPS Pings (every 5s)   │ (SQLite DB)    │ (OTPs, Cache)     │
                                                       ├────────────────┴───────────────────┤
                                                       │ Cloudflare Durable Object          │
                                                       │ OrderTrackingRoom (1 DO per Order) │
                                                       └────────────────┬───────────────────┘
                                                                        │
                                                       ┌────────────────▼───────────────────┐
                                                       │ External Providers                 │
                                                       │ • PhonePe PG (Payments + Webhook)  │
                                                       │ • Meta WhatsApp / MSG91 (Login OTP)│
                                                       │ • Google Maps / Mappls (Maps/ETA)  │
                                                       └────────────────────────────────────┘
```

---

## 3. Live Location Capture & Rider GPS Tracking Pipeline

### Step A — Capturing Customer Live GPS
1. Frontend `nityabloom_zone_location` sends `{ lat, lng, accuracy, line1, line2, zoneId }` to `POST /api/v1/user/zone`.
2. Backend Worker validates coordinates fall within Bengaluru service geofence (polygon/radius per Zone 1–5) and stores `customer_lat`, `customer_lng`, and `zone_id` on the user's selected address and subsequent `orders` row in **D1**.
3. For exact turn-by-turn navigation, the Delivery Boy App launches Google Maps Intent:  
   `https://www.google.com/maps/dir/?api=1&destination=${order.customer_lat},${order.customer_lng}`

### Step B — Connecting the Separate Delivery Partner App
The separate Delivery App authenticates riders via Rider Phone OTP (`role = 'rider'`) and interacts with 5 Worker endpoints:

| Method & Endpoint | Called By Rider App When | Action on Cloudflare Backend |
|---|---|---|
| `GET /api/v1/rider/orders?status=assigned` | Rider opens app / polls every 10s | Returns assigned orders with pickup hub, customer name, masked/direct phone, `customer_lat/lng`, items list (**never returns `delivery_otp`!**). |
| `POST /api/v1/rider/orders/:orderId/accept` | Rider swipes "Accept Delivery" | Sets `status_badge = 'Out for delivery'`, broadcasts status event to `OrderTrackingRoom` DO. |
| `POST /api/v1/rider/orders/:orderId/location` | Background GPS service fires every **5 seconds** while en route | Payload `{ lat, lng, heading, speed }`. Worker forwards to Durable Object `ORDER_TRACKING.idFromName(orderId)` → calculates ETA/distance → pushes JSON over WebSocket to any open Customer Tracking tab AND persists last known coordinate in D1/KV. |
| `POST /api/v1/rider/orders/:orderId/verify-otp` | Rider reaches customer gate & enters 4-digit OTP spoken by customer | Verifies 4-digit OTP against hashed/stored D1 `delivery_otp` (max 5 attempts). On match: marks `otp_status = 'Verified'`, `status_badge = 'Delivered'`, closes tracking DO room, and triggers "Delivered" WhatsApp confirmation. |
| `POST /api/v1/rider/duty` | Rider toggles Online / Off Shift | Updates `riders.duty` in D1 so Admin Dispatch (`nityabloom_admin_quotes_dispatch`) only shows active riders. |

### Step C — Real-Time Tracking in Customer Browser
- On `nityabloom_home_order_tracking_nb_10482`, replace static `map_route.jpg` with an interactive map tile layer (e.g., **Leaflet + OpenStreetMap**, **Mappls**, or **Google Maps JS**) plotting Hub pin → Moving Rider pin → Customer GPS pin (`customer_lat, customer_lng`).
- Open WebSocket `wss://api.nityabloom.in/api/v1/orders/${orderId}/track` connected to the Cloudflare **Durable Object** for that `orderId`.
- Whenever a `{ lat, lng, etaMin, distanceKm }` frame arrives over WebSocket (or 5s fallback `GET /api/v1/orders/${orderId}/track` poll), call `NityaBloomState.updateRiderLocation(orderId, telemetry)` so both desktop & mobile tracking pages move the pin and update the ETA pill without refresh.

---

## 4. Dual-OTP Verification Flows (How Both OTPs Work Safely)

### OTP #1 — Customer / Rider Login Verification (WhatsApp OTP)
1. User enters name & 10-digit Indian mobile on `nityabloom_login` (protected by **Cloudflare Turnstile** invisible/managed challenge widget).
2. `POST /api/v1/auth/otp/send`:
   - Verifies Turnstile token with `https://challenges.cloudflare.com/turnstile/v0/siteverify`.
   - Enforces KV rate limit (max 3 OTPs per phone per 15 min, cooldown 30s).
   - Generates cryptographically random 4-digit (or 6-digit) code using `crypto.getRandomValues`.
   - Hashes OTP with `SHA-256(otp + phone + PEPPER)` and stores in **Cloudflare KV** with `expirationTtl: 300` (5 minutes) and `attempts: 0`.
   - Dispatches OTP via **Meta WhatsApp Cloud API** (Utility Authentication Template) or MSG91 WhatsApp API.
3. `POST /api/v1/auth/otp/verify` (`nityabloom_otp_verification`):
   - Compares hash in KV (constant-time), deletes KV key on success (one-time use), upserts user in D1 `users`, and sets a signed **`HttpOnly; Secure; SameSite=Lax`** JWT session cookie.
   - **Critical:** Remove the frontend demo `'1234'` check (`nityabloom_otp_verification/code.html`) before production launch.

### OTP #2 — Order Handover Proof (Delivery Verification OTP)
- **Why it's separate:** Prevents rider fraud (marking delivered without reaching customer) without needing QR hardware scanners.
- **Generation:** Generated **server-side** using `crypto.getRandomValues` ONLY when PhonePe webhook confirms `PAYMENT_SUCCESS` (or when COD/Corporate order is confirmed). Stored in D1 `orders.delivery_otp` (returned ONLY to the authenticated Customer owner in `GET /api/v1/orders/:id` and masked in Admin `otp_status`). **NEVER sent to the Delivery Partner App.**
- **Verification:**
  1. Customer sees the 4 digits in `nityabloom_home_order_tracking_nb_10482` (or `nityabloom_home_mobile_order_tracking_nb_10482`).
  2. At doorstep delivery, customer reads the 4 digits to the delivery partner.
  3. Rider enters those 4 digits in the Separate Delivery App → hits `POST /api/v1/rider/orders/:id/verify-otp`.
  4. Worker checks `enteredOtp === order.delivery_otp` (throttled to max 5 wrong guesses), sets `status_badge = 'Delivered'`, `otp_status = 'Verified'`, `delivered_at = now`, and broadcasts `Delivered` to Customer & Admin.

---

## 5. PhonePe Payment Gateway Integration (Cloudflare Workers)

PhonePe Standard Checkout / PG Pay API works natively on Cloudflare Workers using Web Standard `fetch` and **`crypto.subtle.digest('SHA-256', ...)`** (since Workers do not require Node's `crypto` module).

### Step 1 — Initiate Payment (`POST /api/v1/checkout/phonepe-init`)
1. Receive `{ portal, slotId, addressId, quoteId? }` from authenticated user. **Never trust price/total sent from browser.**
2. Recompute subtotal from D1 `product_packs.price_paise` + `delivery_zones.fee_paise` + `delivery_slots.fee_paise` (or D1 `quotes.total_paise` for Custom portal), verify stock (`stock_status = 'in'`), create `Pending` order row in D1 (`merchantTransactionId = orderId`).
3. Build PhonePe Pay payload (amounts in **paise**, i.e., ₹480 = `48000`):
   ```ts
   const payload = {
     merchantId: env.PHONEPE_MERCHANT_ID,
     merchantTransactionId: orderId, // e.g. "NB-10512" (max 35 alphanumeric/hyphen)
     merchantUserId: user.id,
     amount: totalPaise,
     redirectUrl: `https://nityabloom.in/api/v1/checkout/phonepe-return?orderId=${orderId}`,
     redirectMode: "REDIRECT",
     callbackUrl: `https://api.nityabloom.in/api/v1/webhooks/phonepe`,
     mobileNumber: user.phone,
     paymentInstrument: { type: "PAY_PAGE" } // or UPI_INTENT on mobile
   };
   const base64Payload = btoa(JSON.stringify(payload));
   const xVerify = await sha256Hex(base64Payload + "/pg/v1/pay" + env.PHONEPE_SALT_KEY) + "###" + env.PHONEPE_SALT_INDEX;
   ```
4. `POST` to PhonePe (`https://api-preprod.phonepe.com/apis/pg-sandbox/pg/v1/pay` for UAT, `https://api.phonepe.com/apis/hermes/pg/v1/pay` for Prod) with header `X-VERIFY: xVerify`.
5. Return `data.instrumentResponse.redirectInfo.url` to frontend so the browser redirects straight to PhonePe UPI / QR / Card sheet.

### Step 2 — Authoritative Server-to-Server Webhook (`POST /api/v1/webhooks/phonepe`)
1. PhonePe posts `{ response: "<base64>" }` with header `X-VERIFY`.
2. Worker verifies:  
   `sha256Hex(body.response + env.PHONEPE_SALT_KEY) + "###" + env.PHONEPE_SALT_INDEX === request.headers.get("X-VERIFY")`
3. Decode `JSON.parse(atob(body.response))`:
   - If `code === "PAYMENT_SUCCESS"`:
     - Idempotently mark `orders.payment_status = 'Paid'`, store `payment_txn_id = data.transactionId`.
     - Generate 4-digit `delivery_otp`, set `status_badge = 'Order confirmed'`, clear user's cart in D1/KV.
     - Notify Admin Orders & send WhatsApp order confirmation.
   - If failed/declined: set `payment_status = 'Failed'` so customer can retry on `HomeCheckout` / `HotelCheckout`.

### Step 3 — Redirect Landing & Status Check Fallback (`GET /api/v1/checkout/phonepe-return`)
- Never blindly trust redirect query params: call PhonePe Status API (`GET /pg/v1/status/{merchantId}/{merchantTransactionId}` with `X-VERIFY = sha256Hex("/pg/v1/status/..." + saltKey) + "###" + saltIndex`) if the webhook hasn't arrived yet, then `302` redirect to `nityabloom_home_order_tracking_nb_10482?orderId=${orderId}` (or `nityabloom_hotel_canteen_orders` / `nityabloom_custom_quote_detail`).

---

## 6. Complete Database Schema (Cloudflare D1 SQLite)

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',       -- 'customer' | 'rider' | 'admin'
  active_portal TEXT,                          -- 'home' | 'hotel' | 'custom'
  zone_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  portal TEXT NOT NULL,                        -- 'home' | 'hotel' | 'custom'
  label TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  address_line TEXT NOT NULL,
  pincode TEXT,
  zone_id INTEGER,
  lat REAL,
  lng REAL,
  gps_accuracy_m INTEGER
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  portal TEXT NOT NULL,                        -- 'home' | 'hotel' | 'custom'
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT NOT NULL,
  stock_status TEXT NOT NULL DEFAULT 'in',     -- 'in' | 'out'
  visibility TEXT NOT NULL DEFAULT 'visible',  -- 'visible' | 'hidden'
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE product_packs (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  pack_key TEXT NOT NULL,
  price_paise INTEGER NOT NULL,
  per_kg_paise INTEGER,
  is_default INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE delivery_zones (
  id TEXT PRIMARY KEY,
  portal TEXT NOT NULL,
  name TEXT NOT NULL,
  areas TEXT NOT NULL,
  fee_paise INTEGER NOT NULL,
  hub_lat REAL NOT NULL,
  hub_lng REAL NOT NULL,
  rate_adjustment_pct REAL DEFAULT 0
);

CREATE TABLE delivery_slots (
  id TEXT PRIMARY KEY,
  portal TEXT NOT NULL,
  name TEXT NOT NULL,
  window_label TEXT NOT NULL,
  fee_paise INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE riders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  hub_name TEXT NOT NULL,
  vehicle_no TEXT,
  duty_status TEXT NOT NULL DEFAULT 'off',     -- 'on' | 'off'
  last_lat REAL,
  last_lng REAL,
  last_seen_at TEXT
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,                         -- e.g. 'NB-10482', '#NB-HC-4109'
  user_id TEXT NOT NULL,
  portal TEXT NOT NULL,                        -- 'home' | 'hotel'
  address_text TEXT NOT NULL,
  customer_lat REAL,
  customer_lng REAL,
  zone_label TEXT NOT NULL,
  slot_label TEXT NOT NULL,
  items_json TEXT NOT NULL,                    -- authoritative snapshot of pack, qty, price_paise
  items_summary TEXT NOT NULL,
  total_paise INTEGER NOT NULL,
  payment_status TEXT NOT NULL,                -- 'Pending' | 'Paid' | 'Failed' | 'Refunded'
  payment_txn_id TEXT,
  rider_id TEXT,
  rider_name TEXT DEFAULT 'Unassigned',
  rider_lat REAL,
  rider_lng REAL,
  eta_minutes INTEGER,
  delivery_otp TEXT,                           -- 4-digit OTP verified by rider at doorstep
  otp_attempts INTEGER DEFAULT 0,
  otp_status TEXT DEFAULT 'Pending verification',
  status_badge TEXT NOT NULL,                  -- 'Order confirmed' | 'Out for delivery' | 'Delivered' | 'Scheduled' | 'Cancelled'
  date_iso TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE quotes (
  id TEXT PRIMARY KEY,                         -- e.g. 'NB-Q-2041'
  user_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  title TEXT NOT NULL,
  delivery_label TEXT NOT NULL,
  address_text TEXT NOT NULL,
  customer_lat REAL,
  customer_lng REAL,
  status TEXT NOT NULL DEFAULT 'Pending',      -- 'Pending' | 'Quoted' | 'Paid'
  items_json TEXT NOT NULL,                    -- [{ name, qty, unit, rate }]
  delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL DEFAULT 0,
  payment_txn_id TEXT,
  notes TEXT,
  rider_name TEXT DEFAULT 'Unassigned',
  created_at TEXT NOT NULL
);
```

---

## 7. Complete Master Backend Feature Checklist (Ready-to-Deliver E-Commerce + Tracking)

1. **Auth, Security & Bot Protection**
   - Cloudflare Turnstile validation on `nityabloom_login`.
   - WhatsApp OTP send/verify via Meta Cloud API / MSG91 + KV 5-minute hashed storage + attempt lockout.
   - HttpOnly JWT cookie for Customer/Admin web sessions; Bearer JWT for Separate Delivery Partner App.
   - Role middleware (`customer` vs `rider` vs `admin`) + Cloudflare Access Zero Trust lock on `/api/v1/admin/*`.

2. **Serviceability, Zones & Geocoding**
   - Resolve customer `lat/lng` against Bengaluru Zone 1–5 polygons/hub distances.
   - Return `"Outside delivery zone"` rejection cleanly when coordinates fall outside service radius (already handled visually by `nityabloom_home_checkout` & `nityabloom_hotel_canteen_checkout`).

3. **Catalog, Pricing & Inventory Engine**
   - Draft vs Published catalog workflow matching `nityabloom_admin_catalog` (KV cache purge on Publish).
   - Daily morning rate sync (`nityabloom_admin_pricing_slots`) updating Home/Hotel pack prices.
   - R2 presigned/worker upload endpoint (`POST /api/v1/admin/upload`) replacing base64 previews for product photos.
   - Transactional stock verification & deduction inside checkout D1 batch transaction.

4. **Cart, Checkout & PhonePe Payments**
   - Server-persistent portal-scoped carts (`home` & `hotel`).
   - Server-calculated bill totals (`items + zoneFee + slotFee`).
   - PhonePe PG Pay init, `X-VERIFY` S2S webhook handler, Status Check fallback, and PhonePe Refund API on Admin cancellations.

5. **Custom Events & Hotel B2B Workflows**
   - Custom Quote lifecycle (`Pending` submitted by client → Admin enters unit rates & `Quoted` → Valid-until expiry check → Customer approves & pays via PhonePe → `Paid` → Dispatch).
   - Hotel & Canteen bulk repeat-order & scheduled 24h / 48h / 3-day morning dispatch slots.

6. **Dispatch, Live Tracking & Delivery Partner App**
   - Admin Dispatch assignment (`assignRiderToOrder`) sending Push Notification (FCM / OneSignal) or WhatsApp alert to assigned Delivery Rider.
   - Separate Delivery App GPS stream (`POST /api/v1/rider/orders/:id/location`) broadcasting via Cloudflare Durable Objects WebSocket to Customer Tracking (`NB-xxxx`).
   - Doorstep 4-digit Handover OTP verification (`POST /api/v1/rider/orders/:id/verify-otp`) + optional R2 proof-of-delivery photo.

7. **Frontend Adapter Switch (`shared/nityabloom-state.js`)**
   - Keep every screen's `window.NityaBloomState` API method name unchanged; replace `localStorage` persistence inside `shared/nityabloom-state.js` with authenticated `fetch('/api/v1/...')` calls so all 29 screens connect without UI rewrites.
