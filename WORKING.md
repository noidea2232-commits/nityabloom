# NityaBloom — Architecture Audit & Implementation Plan (`WORKING.md`)

> **Repository:** `https://github.com/noidea2232-commits/nityabloom`  
> **Target Stack:** Cloudflare Workers (Hono, V8 isolate compatible) + Cloudflare D1 (SQLite) + Cloudflare KV / R2 (as needed) + Existing Static Frontend (`stitch_ntiyabloom_2.0/`, `shared/`, `images/`)

---

## 1. Existing Frontend Audit

The repository is a static interactive prototype orchestrated by `index.html` (an iframe shell with a click/href router `HREF_MAP` and `resolveLabel`) loading 28 screens from `stitch_ntiyabloom_2.0/*/code.html`. Shared client state is managed in `shared/nityabloom-state.js` via `localStorage` keys:
- `nb_auth_user_v1` — mock user `{ name, phone, otpCode }`
- `nb_zone_location_v1` — selected zone & address
- `nb_active_portal_v1` — portal lock (`home` | `hotel` | `custom`)
- `nb_cart_v1` — cart items keyed by `<portal>:<slug>` (e.g. `home:jasmine`, `hotel:onion`)

### 1.1 Screens, Form Inputs, Button Actions & Expected Data Shapes

| Group | Screen ID | Key DOM IDs / Inputs | Primary Actions / Events | Expected Data Shape |
|---|---|---|---|---|
| **Onboarding** | `nityabloom_landing` | — | `Login` / `Get Started` | Navigates to login |
| | `nityabloom_login` | `#login-form`, `#login-name` (`name="fullName"`), `#login-mobile` (`name="mobile"`, 10 digits) | `#button-primary` (`Send OTP on WhatsApp`), `#wa-continue-btn` (`Enter OTP`) | `{ name, phone }` (currently sets mock `otpCode: "4829"`) |
| | `nityabloom_otp_verification` | `#otp-form`, 4x `.otp-digit` inputs | `#autofill-otp-btn`, `#resend-btn`, `#button-primary` (`Verify & Continue`) | 4-digit OTP string; redirects to `nityabloom_zone_location` or `nityabloom_choose_portal` |
| | `nityabloom_zone_location` | `#zone-form`, `#zones-grid`, `#addr-line1`, `#addr-line2` | `#allow-location-btn`, `#manual-location-btn`, `#reopen-location-popup`, `#button-primary` (`Continue to Choose Portal`) | `{ zoneId, name, area, shortArea, address1, address2, lat, lng }` |
| | `nityabloom_choose_portal` | — | `Enter Home`, `Enter Hotel & Canteen`, `Enter Custom` | Sets `nb_active_portal_v1` (`home` \| `hotel` \| `custom`) |
| **Home (Retail)** | `nityabloom_home_shop` | Search input, category filter buttons (`Flowers`, `Vegetables`, `Fruits`, `Pooja essentials`), pack buttons (`String`, `250 g`, `500 g`, `1 kg`, `2 kg`, `Bunch`) | `AddToCartButton` (`addToCart`) | Product + pack variants `{ id, portal: 'home', name, pack, price, qty, img }` |
| | `nityabloom_home_product_detail` | Pack selector (`String (1m)`, `250 g`, `500 g`, `1 kg`) | `AddToCartButton` | Single product detail + pack pricing |
| | `nityabloom_home_delivery_slots` | Slot cards | Slot selection | `{ slotCode, label, window, fee }` |
| | `nityabloom_home_cart_drawer` | Qty stepper buttons (`-`, `+`) | `Proceed to Checkout` | Cart summary `{ count, total, items[] }` |
| | `nityabloom_home_checkout` | `#home-zone-select`, `#home-zone-fee`, `#home-bill-total`, `#toggle-add-addr`, `#add-addr-form` (street + 6-digit pincode) | State pills (`Ready`, `Processing`, `Failed`, `Pending`, `Outside zone`), slot buttons (`30-40 min Express`, `Within 1 hour`, `Evening`, `Night`), `#home-pay-btn` (`Pay ₹842 with PhonePe`) | Order checkout payload `{ portal: 'home', address, pincode, zoneId, slotId, items[] }` |
| | `nityabloom_home_orders` | Search input, filter tabs (`All`, `Active`, `Delivered`, `Cancelled`) | View / Track order | Order list items |
| | `nityabloom_home_order_tracking_nb_10482` | `#panel-map`, `#panel-waiting`, `#panel-delivered`, `#partner-card`, `#otp-card` | `.track-tab` (`Out for delivery`, `Waiting (no map)`, `Delivered`) | Order tracking `{ orderId, status, rider, deliveryOtp, lat, lng, deliveredAt }` |
| | `nityabloom_home_account` | — | `Add address`, `Log out` | User profile & saved addresses |
| **Home (Mobile)** | `nityabloom_home_mobile_shop` | `#mobile-search`, `#in-stock-only`, `#open-filter-sheet`, `#apply-filter-sheet` | Pack & category sheets, `AddToCartButton` | Same as `home_shop` |
| | `nityabloom_home_mobile_cart` | Qty `-` / `+` buttons | `Proceed to Checkout` | Same as `home_cart_drawer` |
| | `nityabloom_home_mobile_checkout` | Slot buttons (`30–40 min Express ₹29`, `Within 1 hour ₹15`, `Evening Free`, `Night Free`) | `Pay with PhonePe` | Same as `home_checkout` |
| | `nityabloom_home_mobile_order_tracking_nb_10482` | — | Tracking view | Same as `home_order_tracking` |
| **Hotel & Canteen (Bulk)** | `nityabloom_hotel_canteen_bulk_shop` | Search input, category tabs (`All bulk`, `Vegetables`, `Fruits`, `Flowers`), slot filter | `AddToCartButton` (25–30 kg bags / crates) | `{ id, portal: 'hotel', name, pack, price, perKg, qty, img }` |
| | `nityabloom_hotel_canteen_repeat_order` | Search input | `Approve order` | Past bulk order template |
| | `nityabloom_hotel_canteen_orders` | Search input | View weekly orders | Bulk order history |
| | `nityabloom_hotel_canteen_checkout` | `#hotel-zone-select`, `#hotel-toggle-addr`, `#hotel-add-addr-form` (Kitchen/Bay + 6-digit Pincode), `#hotel-pay-btn` | State pills, slot buttons (`Within 24 hours`, `Within 48 hours`, `Scheduled 3-day window`), `Pay ₹842 with PhonePe` | Bulk checkout payload |
| **Custom (Quotation)** | `nityabloom_custom_new_request` | `#quote-request-form`, `#quick-catalog-select`, `#quick-catalog-qty`, `#delivery-date`, `#delivery-address`, dynamic item rows (`name`, `qty`, `notes`) | `#add-row-btn`, `#button-primary` (`Submit quote request`) | `{ items: [{ name, qty, unit, notes }], deliveryDate, deliveryAddress }` |
| | `nityabloom_custom_my_quotations` | — | View quote status (`Pending`, `Quoted`, `Paid`) | Quotation list |
| | `nityabloom_custom_quote_detail` | `#tab-quoted`, `#tab-pending` | `#button-primary` (`Approve and pay with PhonePe`) | `{ quoteId, items[], deliveryFee, total, status }` |
| **Admin** | `nityabloom_admin_orders` | `#admin-search`, date filter, `#d-rider-select`, `#assign-rider-btn` | Portal tabs (`All`, `Home`, `Hotel & Canteen`, `Custom`), order drawer | Orders + manual rider assignment |
| | `nityabloom_admin_catalog` | `#add-cat-form`, `#new-cat-input`, `#item-search`, `#stock-filter`, `#vis-filter`, `#drawer-name`, `#drawer-category`, `#drawer-desc`, `#drawer-img-input`, `#copy-target-portal`, `#copy-new-price`, `#bulk-price-delta` | `#publish-btn`, `#discard-btn`, `#add-item-btn`, `#save-item-btn`, bulk hide/price/delete | Catalog items + pack variants per portal |
| | `nityabloom_admin_pricing_slots` | `#custom-pct-input`, `#zone-name-input`, `#zone-areas-input`, `#zone-fee-input`, `#zone-adj-input`, `#custom-fee-input`, `#custom-free-input`, `#custom-validity-input`, `#custom-notice-input` | Portal tabs, `Daily rates` / `Zones` / `Slots` tabs, `-5%`/`+5%`/`+10%`, `#publish-rates-btn`, `#save-zone-dialog`, `#save-slots-btn`, `#save-custom-settings` | Dynamic rates, zones, slots, custom quote settings |
| | `nityabloom_admin_quotes_dispatch` | `#q-notes`, `#q-delivery-fee`, item rate inputs | `Quotation desk` / `Dispatch` tabs, `#send-quote-btn`, `Assign` rider button | Quote pricing + unassigned order dispatch |
| | `nityabloom_admin_customers` | `#customer-search` | `#close-customer-drawer` | Customer profiles & order history |

---

## 2. Payment Gateway Findings

- **Provider Referenced:** **PhonePe** (explicitly named in `#home-pay-btn`, `#hotel-pay-btn`, `nityabloom_custom_quote_detail`, and `nityabloom_admin_quotes_dispatch` e.g. `TXN-PP-89012`).
- **Current Implementation:** Purely mocked UI buttons and state-pill simulators (`Ready`, `Processing`, `Failed`, `Pending`, `Outside zone`). No PhonePe Standard Checkout / PG v1/v2 API calls, merchant ID, salt/client credentials, or S2S webhook handlers exist in the repo.

---

## 3. Discrepancies Between Existing Frontend & NityaBloom Requirements

1. **Authentication & 60-Day Session:**
   - *Repo:* Hardcoded mock OTP `'4829'` in `localStorage` (`nb_auth_user_v1`), no server validation, accepts 10 digits without `+91XXXXXXXXXX` E.164 normalization.
   - *Required:* Real WhatsApp OTP delivery & verification, server-side `+91XXXXXXXXXX` normalization with `UNIQUE` constraint (preventing duplicate accounts for the same number), and a 60-day persistent `HttpOnly` session.
2. **Order IDs & Tracking Security / Privacy:**
   - *Repo:* Static/short mock IDs (`NB-10482`, `NB-HC-4109`, `NB-Q-2041`), static `map_route.jpg`, and hardcoded 4-digit OTP display.
   - *Required:* Server-generated `NB-YYYYMMDD-XXXX` order IDs, unguessable tracking tokens, live GPS streaming only while rider is active & on an accepted trip, strict 4-digit doorstep OTP verification on handover, immediate GPS wipe/lock (`gps_locked = 1`) upon delivery, and 24-hour tracking link expiration (`expires_at = delivered_at + 24h`).
3. **Missing Rider Portal / Endpoints:**
   - *Repo:* No rider UI exists; riders are only static mock rows (`Manjunath K.`, `Suresh R.`, `Prakash V.`) in Admin Orders & Dispatch.
   - *Required:* Rider duty toggle (`is_on_duty`), order acceptance, live GPS ingestion endpoint (rejected if off-duty or trip not active/accepted), and 4-digit doorstep OTP verification endpoint.
4. **Dynamic Pricing & Zone Consistency:**
   - *Repo:* `shared/nityabloom-state.js` defines 5 Bengaluru zones (`Zone 1`–`Zone 5`), whereas `nityabloom_admin_pricing_slots` uses `Zone A`–`Zone C`. Checkout totals (`subtotal = 813` / `750`, `currentTotal = 842`) are hardcoded.
   - *Required:* Server-computed dynamic pricing keyed by `(product_id, category_mode, zone_id, slot_id)` plus pincode/zone validation.
5. **Admin Auth & Analytics:**
   - *Repo:* Admin screens have no authentication/role check and no analytics summary endpoint.
   - *Required:* Role-gated (`role = 'admin'`) endpoints for rate/stock updates, manual rider assignment, quotation pricing, and orders/analytics.
6. **Legacy Relative Form Actions:**
   - *Repo:* Some `<form action="...">` and `AddToCartButton.js` `viewCartUrl` reference legacy filenames (e.g., `../custom-quotations/CustomQuotations.html`, `../home-cart-drawer/HomeCartDrawer.html`) that only work when intercepted by `index.html`.

---

## 4. Ambiguities & Unknowns to Confirm Before Phase 3

- **WhatsApp Provider:** Meta WhatsApp Cloud API directly vs. BSP (Gupshup, Twilio, Interakt, Wati) — exact template name, parameter order, and webhook signature header (`X-Hub-Signature-256` or provider-specific).
- **PhonePe API Version & Credentials:** PhonePe PG v1 (`/pg/v1/pay`, `X-VERIFY` SHA-256 + Salt Index) vs. PhonePe PG v2 OAuth (`client_id`, `client_secret`, `/checkout/v2/pay`) — exact merchant ID, redirect URL, and S2S callback payload/verification format.
- **Rider App Surface:** Whether riders will use a dedicated lightweight HTML screen added under `stitch_ntiyabloom_2.0/` (or `/rider`) or an external client calling the Worker API.
- **Pincode-to-Zone Mapping:** Exact list of serviceable Bengaluru pincodes per zone and whether out-of-zone orders are hard-blocked at checkout or allowed with a surcharge.

---

## 5. Phased Implementation Checklist

### Phase 1: Audit & Schema (Complete)
- [x] Clone repository and audit all 28 frontend screens & `shared/` scripts
- [x] Document frontend contracts, payment provider (PhonePe), and discrepancies in `WORKING.md`
- [x] Create Cloudflare D1 `schema.sql` with normalized tables, indexes, and seed data

### Phase 2: Hono Worker + Bindings (Complete)
- [x] Initialize `package.json`, `tsconfig.json`, `wrangler.jsonc`, `.assetsignore`, and `.dev.vars.example`
- [x] Configure D1 (`DB`), KV (`SESSIONS`), R2 (`BUCKET`), and Workers Static Assets (`ASSETS`)
- [x] Implement V8-compatible utilities (`src/lib/phone.ts`, `crypto.ts`, `session.ts`, `pricing.ts`)
- [x] Build modular Hono API routes (`/api/auth`, `/api/zones`, `/api/catalog`, `/api/orders`, `/api/quotations`, `/api/track`, `/api/rider`, `/api/admin`)
- [x] Verify local D1 execution (`schema.sql`), `npm run typecheck`, and `npx wrangler deploy --dry-run`

### Phase 3: Payments, WhatsApp & Webhooks (Complete)
- [x] Implement V8-compatible WhatsApp Cloud API service (`src/lib/whatsapp.ts`) with `notifications` audit logging and dev fallback
- [x] Wire WhatsApp notifications into login OTP (`auth.ts`), quotation ready (`admin.ts`), order confirmed (`payments.ts`), and order delivered (`rider.ts`)
- [x] Implement PhonePe PG v1 checkout & `X-VERIFY` cryptographic verification (`src/lib/phonepe.ts`)
- [x] Create `/api/payments` routes (`phonepe/initiate`, `phonepe/webhook`, `phonepe-hook`, `status/:merchantTxnId`, dev-only `mock-complete`) with `webhook_events` idempotency
- [x] Add hourly Cron Trigger (`0 * * * *` in `wrangler.jsonc`) and `scheduled` cleanup handler in `src/index.ts`

Required environment secrets/vars for production (see `.dev.vars.example`):
- `SESSION_SECRET` (32+ char signing secret)
- `WHATSAPP_API_URL`, `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OTP_TEMPLATE`
- `PHONEPE_MERCHANT_ID`, `PHONEPE_SALT_KEY`, `PHONEPE_SALT_INDEX`, `PHONEPE_BASE_URL`, `PHONEPE_CALLBACK_URL`, `PHONEPE_REDIRECT_URL`
- `ADMIN_PHONES` (comma-separated `+91XXXXXXXXXX` admin phone numbers)

- [ ] Integrate WhatsApp OTP & order/quote notification sender + audit logging (`notifications`)
- [ ] Integrate PhonePe payment initiation + S2S callback webhook with signature verification & `webhook_events` idempotency
- [ ] Add Cloudflare Cron Trigger (or scheduled cleanup) for expired OTPs and 24h post-delivery tracking lock

### Phase 4: Frontend Wiring (Complete)
- [x] Upgraded `shared/nityabloom-state.js` (`NBState` / `nbApi`) with `credentials: 'include'`, 60-day session hydration, WhatsApp OTP auth, dynamic catalog/zone/pincode helpers, PhonePe checkout, and quotation helpers
- [x] Wired Onboarding (`login`, `otp_verification`, `zone_location`), Home/Mobile/Hotel/Custom checkout & quotation screens, Live Tracking (5s polling + `gps_locked` + `410` expiry), and all 5 Admin screens
- [x] Added Rider Portal (`stitch_ntiyabloom_2.0/nityabloom_rider_app/code.html`) + `/rider` and `/track/:token` routes

### Phase 5: Local E2E Tests & Cloudflare Deploy (Complete)
- [x] Created automated E2E test suite in `tests/e2e.test.ts` (`npm run test:e2e` — 4/4 test groups passing against local Wrangler + D1)
- [x] Configured production observability & `env.production` in `wrangler.jsonc`
- [x] Deferred R2 (`BUCKET`) binding for initial launch (D1 + KV + Workers Static Assets active); R2 will be re-enabled later for admin catalog image uploads, quotation PDF/invoice attachments, and rider delivery proof photos.
- [x] Verified `npm run typecheck`, `npm run test:e2e`, and `npx wrangler deploy --dry-run`
- [x] Deployed to Cloudflare production: `https://nityabloom-production.nityabloom-worker.workers.dev` (Cron `0 * * * *`)
- [x] Added Rider Approval workflow (`approval_status` in `schema.sql` + `migrations/001_rider_approval.sql`, `/api/admin/riders`, `/api/admin/riders/:riderId/approval`, `rider.ts` approval guards, and Admin Dispatch UI Approve/Suspend controls) while preserving exact original Stitch visual fidelity (`index.html` restored to original 28-screen bar).
- [x] Set `SESSION_SECRET` and `ADMIN_PHONES` (`+919900111222`) on `--env production`
- [ ] Remaining third-party secrets to set once ready: `WHATSAPP_API_URL`, `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OTP_TEMPLATE`, `PHONEPE_MERCHANT_ID`, `PHONEPE_SALT_KEY`, `PHONEPE_SALT_INDEX`, `PHONEPE_BASE_URL`, `PHONEPE_CALLBACK_URL`, `PHONEPE_REDIRECT_URL`, `TURNSTILE_SECRET_KEY`

---

## 6. OWASP Security Hardening Summary

### Fixes Applied
1. **A01 — Tracking Anti-IDOR (`src/routes/orders.ts`):** Secured `GET /api/v1/orders/:orderId/track` (HTTP + WebSocket upgrade to `OrderTrackingRoom`) with `resolveSessionUser(c)` (`401` unauthenticated) and strict owner/assigned-rider/admin authorization (`403` otherwise). Confirmed `delivery_otp` is omitted from `GET /api/v1/rider/orders` and masked in `GET /api/v1/admin/orders`.
2. **A01/A04 — Admin Order Status Allow-List (`src/routes/admin.ts`):** Restricted `POST /api/v1/admin/orders/:orderId/status` to `ALLOWED_ORDER_STATUSES` and blocked reverting a `Delivered` order.
3. **A02 — Production Secret Guard (`src/lib/crypto.ts`, `src/lib/session.ts`, `src/routes/auth.ts`):** Added `getSessionSecret(env)` failing closed if `SESSION_SECRET` is `< 32` chars in `production`.
4. **A04 — Webhook Amount Verification (`src/routes/orders.ts`):** Verified `decoded.data.amount === order.total_paise` in `POST /api/v1/webhooks/phonepe` alongside `X-VERIFY` and idempotent `Paid` checks.
5. **A05 — Security Headers & Safe CORS (`src/index.ts`):** Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(self)`, HTTPS `HSTS`, and origin-allowlisted CORS (`Vary: Origin`, `Access-Control-Allow-Credentials: true`, no `*`).
6. **A07 — Strict `dev_otp` & Rate-Limit Enforcement (`src/routes/auth.ts`):** Fixed `isDev` to check `c.env.ENVIRONMENT === 'development'` strictly so `dev_otp` is never returned in production and KV OTP cooldown/rate-limits are always enforced in production.
7. **A09/A10 — Sanitized Errors & Outbound Timeouts (`src/index.ts`, `src/lib/whatsapp.ts`, `src/lib/phonepe.ts`, `src/routes/auth.ts`):** Added `AbortSignal.timeout(8000)` (WhatsApp/PhonePe) and `AbortSignal.timeout(5000)` (Turnstile) and sanitized `onError` (`{ error, code }`).

### Remaining Operational Items & Client Decisions Needed
- **Configured Production Secrets (`npx wrangler secret list --env production`):** `SESSION_SECRET`, `ADMIN_PHONES`.
- **Admin Phone Numbers (`ADMIN_PHONES`):** Provide comma-separated `+91XXXXXXXXXX` numbers for all admins (`npx wrangler secret put ADMIN_PHONES --env production`).
- **Rider APK Integration Key (`RIDER_APP_KEY`):** Once the Rider APK team shares their API key, set `npx wrangler secret put RIDER_APP_KEY --env production` (sent via `X-Rider-App-Key` header on `/api/v1/rider/*`).
- **Google Maps (`GOOGLE_MAPS_API_KEY`):** Set `npx wrangler secret put GOOGLE_MAPS_API_KEY --env production` to enable live Google Maps rendering on desktop & mobile order tracking (falls back cleanly to the SVG route map when unset).
- **Custom Domain (`nityabloom.in`):** Attach `nityabloom.in` and `www.nityabloom.in` in Cloudflare Dashboard -> **Workers & Pages -> `nityabloom-production` -> Settings -> Domains & Routes**.
- **WhatsApp Cloud API:** Complete MSME verification, then set `WHATSAPP_API_URL`, `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OTP_TEMPLATE`.
- **PhonePe & Turnstile:** Set `PHONEPE_*` and `TURNSTILE_SECRET_KEY` via `npx wrangler secret put ... --env production`.
- **Cloudflare R2 (`BUCKET`):** Requires billing card activation on the Cloudflare account before enabling `r2_buckets` for catalog/proof uploads.

### Live End-to-End Verification Checklist (After Setting Secrets)
- **Top Bar & Logo:** Prototype `.proto-bar` (`index.html`) and landing top header (`nityabloom_landing`) are hidden; replaced `images/logo.svg`, `images/logo.png`, and `images/logo.jpg` with the new Nityabloom lotus/marigold emblem + wordmark logo across all 28 screens and `index.html` favicon.
- **Service Zones (Zone 1–5):** Updated in `schema.sql`, `migrations/002_update_zones.sql`, `shared/nityabloom-state.js`, and geofence (`auth.ts`) to Zone 1 (Malur), Zone 2 (Chikka Tirupathi), Zone 3 (Varthur), Zone 4 (Yeshwanthpur), and Zone 5 (Jayanagar & JP Nagar).
- **Direct Entry Without WhatsApp API:** `POST /api/v1/auth/demo-entry` (and `NityaBloomState.directEntry` on `nityabloom_login` / `nityabloom_otp_verification`) issues a real 60-day `HttpOnly` session when `WHATSAPP_*` is unconfigured (`403` once WhatsApp API is active).
1. **Customer OTP & Checkout:** Open `/`, log in with WhatsApp OTP, select Zone 1, add item to cart, complete PhonePe payment, and confirm `delivery_otp` appears on the order tracking page.
2. **Rider APK & Live Google Maps:** Sign in on Rider APK (`POST /api/v1/auth/otp/verify` + `X-Rider-App-Key`), toggle duty ON (`POST /api/v1/rider/duty`), accept order, stream GPS (`POST /api/v1/rider/orders/:id/location`), and verify live marker movement on Google Maps (`OrderTrackingRoom`).
3. **Doorstep Handover & GPS Wipe:** Submit 4-digit `delivery_otp` (`POST /api/v1/rider/orders/:id/verify-otp`) and confirm status transitions to `Delivered` with `rider_lat`/`rider_lng` cleared.

---

## 7. Admin Dashboard Entry & Role Setup
- **Direct Entry URLs & SPA Routes:**
  - `/admin` (or `/admin/orders`) -> `nityabloom_admin_orders`
  - `/admin/catalog` -> `nityabloom_admin_catalog`
  - `/admin/pricing` -> `nityabloom_admin_pricing_slots`
  - `/admin/quotes` -> `nityabloom_admin_quotes_dispatch`
  - `/admin/customers` -> `nityabloom_admin_customers`
  - `/track/:orderId` -> `nityabloom_home_order_tracking_nb_10482` (also PhonePe Home return target)
  - `#screen=nityabloom_admin_*` hash routing is also supported directly without customer portal-lock interference.
- **Merged UI/UX & Auth Behavior:**
  - Sticky header includes `data-admin-access="true"` Admin trigger; `nityabloom_choose_portal` displays **Open Admin Operations Portal** when `role === 'admin'`.
  - `POST /api/v1/auth/logout` clears `users.active_portal = NULL` alongside session revocation so re-login starts fresh at portal choice.
  - Configurable hooks in `shared/nityabloom-state.js`: `WHATSAPP_*` (auto-switches OTP UI vs demo-entry), `PHONEPE_*`, `GOOGLE_MAPS_API_KEY`, `CONTACT_CTA_HREF` (`[data-contact-cta]`), and `WHATSAPP_SHARE_PLACEHOLDER` (`[data-whatsapp-share-btn]`).
- **Portal Navigation:** `nityabloom_choose_portal` displays an **Open Admin Operations Portal** button when signed in with `role: 'admin'`, plus a discreet **Staff / Admin Portal** link in the footer.
- **Role Gating (`401`/`403`):** Opening any `nityabloom_admin_*` screen while unauthenticated (`401`) or signed in as a non-admin (`403`) renders an inline Admin Sign-In Gate (`renderAdminAuthGate` in `shared/nityabloom-state.js`) requiring a phone number listed in `ADMIN_PHONES` (e.g. `+919900111222` in local dev, or configured via `npx wrangler secret put ADMIN_PHONES --env production`).
