# NityaBloom — Frontend Audit Summary & Cloudflare Backend Integration Handoff

> **Target Stack:** Cloudflare Pages (Static Frontend) + Cloudflare Workers (Hono / TypeScript API) + Cloudflare D1 (SQLite) + Cloudflare KV (OTP & Session Tokens) + Cloudflare R2 (Product Images & POD Photos) + Cloudflare Turnstile (Anti-Bot Protection)  
> **Frontend Status:** All 29 screens + unified shell (`index.html`) + shared client state (`shared/nityabloom-state.js`) are wired end-to-end as an interactive prototype backed by `localStorage`. Zero broken links, zero unwired controls, and full Admin ↔ Client portal state synchronization.

---

## 1. What Was Fixed & Updated in This Release

### A. Cross-Portal Admin ↔ Client Live Sync
All five Admin Operations screens now load `shared/nityabloom-state.js` and persist updates to shared state, immediately reflecting across Home, Hotel & Canteen, and Custom portals:

1. **Admin Catalog (`stitch_ntiyabloom_2.0/nityabloom_admin_catalog/code.html`)**
   - Draft mutations (add/edit item, stock toggle, visibility toggle, pack changes, category edits, portal copy, bulk price/hide/delete) persist via `NityaBloomState.saveCatalogDraft(catalogData, unpublishedCount)`.
   - **Publish** calls `NityaBloomState.publishCatalog(catalogData)` and **Discard** calls `NityaBloomState.discardCatalogDraft()`.
   - Client shops (`nityabloom_home_shop`, `nityabloom_home_mobile_shop`, `nityabloom_home_product_detail`, `nityabloom_hotel_canteen_bulk_shop`) read `getPublishedCatalogItems(portal)` and `getCatalogItemByClientId(clientId)` to update prices, stock status, hidden state, and newly added items live.

2. **Admin Pricing, Zones & Slots (`stitch_ntiyabloom_2.0/nityabloom_admin_pricing_slots/code.html`)**
   - Daily rate edits publish via `NityaBloomState.publishDailyRates(portal, rates)` (updating both pricing tables and matching pack prices in the published catalog).
   - Zone additions/edits/deletions, delivery slot toggles/windows/fees, and Custom settings (`deliveryFee`, `freeThreshold`, `quoteValidityHours`, `advanceNoticeHours`) persist via `savePricingConfig(cfg)`.
   - Client checkout & slot screens (`nityabloom_home_delivery_slots`, `nityabloom_home_checkout`, `nityabloom_home_mobile_checkout`) disable unavailable slots and apply live fees and zones.

3. **Admin Orders & Dispatch (`stitch_ntiyabloom_2.0/nityabloom_admin_orders/code.html`, `nityabloom_admin_quotes_dispatch/code.html`)**
   - Client checkout flows append live orders via `addOrder(portal, order)` and clear the ordered portal's cart via `clearPortalCart(portal)`.
   - Admin Orders dynamically renders all Home, Hotel & Canteen, and Custom records with live KPI counters, portal filter tabs, search, working `<input id="admin-date" type="date">` filter, and drawer controls (`#d-rider-select`, `#d-status-select`, `#assign-rider-btn`).
   - Assigning a rider (`assignRiderToOrder`) or changing status (`updateOrder`) reflects immediately in `nityabloom_home_orders`, `nityabloom_hotel_canteen_orders`, `nityabloom_home_order_tracking_nb_10482`, and `nityabloom_home_mobile_order_tracking_nb_10482` (including active tracking stage and rider name).
   - Quotation Desk edits (`updateQuote`) push unit rates, delivery fee, and `Quoted` status directly to `nityabloom_custom_my_quotations` and `nityabloom_custom_quote_detail`, where the client's `Approve and pay with PhonePe` calls `markQuotePaid(quoteId)`.

4. **Admin Customers (`stitch_ntiyabloom_2.0/nityabloom_admin_customers/code.html`)**
   - Dynamically merges signed-in user profile (`getUser()`, `getZone()`) with live Home/Hotel orders (`getAllOrders()`) and Custom quotes (`getQuotes()`).

### B. Client Navigation, Portal Lock & Tactile Micro-Interactions
- Normalized all virtual/placeholder `.html` links across all 29 screens and `index.html` `HREF_MAP` to real relative paths (`../nityabloom_<screen>/code.html`).
- Enforced strict **Portal Lock**: selecting Home, Hotel & Canteen, or Custom isolates the user from unrelated portal chrome; `"Saved addresses"` in Hotel/Custom opens a portal-scoped modal (`openAddressesModal(portal)`) instead of redirecting to Home Account.
- Guarded empty cart checkout in `nityabloom_home_cart_drawer` and `nityabloom_home_mobile_cart`.
- Preserved the Soft 3D Tactile Design System verbatim (`#E8E4DD` surface, `#EFEBE4` secondary, `#C74A17` primary, `#EFC7A4` Home / `#DCE8CC` Hotel / `#EADFC8` Custom tints, `Fraunces 600` + `Nunito 600/700/800`, Lucide outline icons, Add-to-Cart tactile animation in `shared/AddToCartButton.js` + `shared/AddToCart.css`, no QR code scanner on tracking pages).

---

## 2. Frontend State Contract (`localStorage` Keys → Backend Data Sources)

Every key currently stored in `localStorage` by `shared/nityabloom-state.js` (`window.NityaBloomState.KEYS`) maps directly to a Cloudflare backend resource:

| Frontend Key (`NityaBloomState.KEYS`) | Current Purpose | Cloudflare Target Storage |
|---|---|---|
| `nb_auth_user_v1` | Authenticated user (`name`, `phone`) | HttpOnly JWT Session Cookie + D1 `users` table |
| `nb_zone_location_v1` | Selected zone (1–5) & address | D1 `user_addresses` + `zones` table |
| `nb_active_portal_v1` | Active locked portal (`home` / `hotel` / `custom`) | D1 `users.default_portal` / session claim |
| `nb_cart_v1` | Portal-scoped cart items (`home:*`, `hotel:*`) | D1 `cart_items` or KV cart session |
| `nb_addresses_v1` | Saved home/kitchen/venue addresses | D1 `addresses` table (`portal` scoped) |
| `nb_orders_v1` | Home & Hotel orders + rider/status/OTP | D1 `orders` + `order_items` tables |
| `nb_custom_quotes_v1` | Custom quote requests (`Pending` → `Quoted` → `Paid`) | D1 `quotes` + `quote_items` tables |
| `nb_admin_catalog_draft_v1` | Unpublished admin catalog edits | D1 `products` (`is_published = 0` / draft JSON) |
| `nb_admin_catalog_pub_v1` | Live published catalog per portal | D1 `products` & `product_packs` (cached in KV) |
| `nb_pricing_config_v1` | Daily rates, zones, slots, custom settings | D1 `delivery_zones`, `delivery_slots`, `settings` (KV cached) |
| `nb_riders_v1` | Delivery riders & hub duty state | D1 `riders` table |

---

## 3. Recommended Cloudflare Architecture & Database Schema (D1)

### Core Architecture
- **Cloudflare Pages**: Serves `index.html`, `stitch_ntiyabloom_2.0/`, `shared/`, `components/`, and `images/`.
- **Cloudflare Workers** (`/api/*`): Single API Worker bound to:
  - `DB` (**Cloudflare D1** SQLite database)
  - `CACHE` (**Cloudflare KV** for OTP short-lived codes, rate limiting, and published catalog/pricing edge cache)
  - `MEDIA` (**Cloudflare R2** bucket for uploaded product images from Admin Catalog)
  - `TURNSTILE_SECRET` & `PHONEPE_SALT_KEY` / `WHATSAPP_TOKEN` (Worker Secrets)

### Minimal D1 SQLite Schema

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer', -- 'customer' | 'admin'
  active_portal TEXT,                    -- 'home' | 'hotel' | 'custom'
  zone_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  portal TEXT NOT NULL,                  -- 'home' | 'hotel' | 'custom'
  label TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  address_line TEXT NOT NULL,
  pincode TEXT,
  zone_id INTEGER,
  lat REAL,
  lng REAL
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  portal TEXT NOT NULL,                  -- 'home' | 'hotel' | 'custom'
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT NOT NULL,
  stock_status TEXT NOT NULL DEFAULT 'in', -- 'in' | 'out'
  visibility TEXT NOT NULL DEFAULT 'visible', -- 'visible' | 'hidden'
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

CREATE TABLE orders (
  id TEXT PRIMARY KEY,                   -- e.g. 'NB-10482', '#NB-HC-4109'
  user_id TEXT NOT NULL,
  portal TEXT NOT NULL,                  -- 'home' | 'hotel'
  address_text TEXT NOT NULL,
  zone_label TEXT NOT NULL,
  slot_label TEXT NOT NULL,
  items_summary TEXT NOT NULL,
  total_paise INTEGER NOT NULL,
  payment_status TEXT NOT NULL,          -- 'Pending' | 'Paid' | 'Failed' | 'Refunded'
  payment_txn_id TEXT,
  rider_name TEXT DEFAULT 'Unassigned',
  delivery_otp TEXT,                     -- 4-digit OTP verified by rider at doorstep
  otp_status TEXT DEFAULT 'Pending verification',
  status_badge TEXT NOT NULL,            -- 'Order confirmed' | 'Out for delivery' | 'Delivered' | 'Scheduled' | 'Cancelled'
  date_iso TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE quotes (
  id TEXT PRIMARY KEY,                   -- e.g. 'NB-Q-2041'
  user_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  title TEXT NOT NULL,
  delivery_label TEXT NOT NULL,
  address_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending', -- 'Pending' | 'Quoted' | 'Paid'
  items_json TEXT NOT NULL,              -- [{ name, qty, unit, rate }]
  delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  rider_name TEXT DEFAULT 'Unassigned',
  created_at TEXT NOT NULL
);
```

---

## 4. Required API Endpoints (`/api/v1/*`)

| Domain | Method & Path | Maps to Frontend Screen / Method | Integration Notes |
|---|---|---|---|
| **Auth** | `POST /api/v1/auth/otp/send` | `nityabloom_login` | Verify Turnstile token, rate-limit per phone in KV, store 4-digit hashed OTP in KV (`ttl: 300s`), dispatch via Meta WhatsApp Cloud API / MSG91. |
| **Auth** | `POST /api/v1/auth/otp/verify` | `nityabloom_otp_verification` | Verify OTP in KV, upsert `users` row, issue signed HttpOnly `nb_session` JWT cookie. **Never trust client OTP check (`1234`) in production.** |
| **Location** | `POST /api/v1/user/zone` | `nityabloom_zone_location` | Save user zone (1–5) & default address; optionally reverse-geocode browser lat/lng in Worker to auto-match Bengaluru zone. |
| **Catalog** | `GET /api/v1/catalog?portal=home` | `HomeShop`, `HomeMobileShop`, `HomeProductDetail`, `HotelBulkShop` | Serve published items & packs from KV edge cache (invalidated on Admin publish). |
| **Pricing** | `GET /api/v1/pricing?portal=home` | `HomeDeliverySlots`, `HomeCheckout`, `HomeMobileCheckout`, `HotelCheckout` | Return enabled slots, zone fees, and custom thresholds. **Always recalculate order totals server-side from D1 prices before PhonePe init.** |
| **Cart** | `GET/PUT/DELETE /api/v1/cart` | `AddToCartButton.js`, `HomeCartDrawer`, `HomeMobileCart` | Sync cart line items per authenticated user & portal (`home` / `hotel`). |
| **Addresses** | `GET/POST /api/v1/addresses` | `HomeAccount`, `HomeCheckout`, `HotelCheckout`, `openAddressesModal` | CRUD scoped by `portal`. |
| **Checkout** | `POST /api/v1/checkout/phonepe-init` | `HomeDeliverySlots`, `HomeCheckout`, `HomeMobileCheckout`, `HotelCheckout` | Create `Pending` order in D1, call PhonePe PG Pay API v1/v2 with Worker checksum (`X-VERIFY`), return redirect URL / UPI intent. |
| **Webhook** | `POST /api/v1/webhooks/phonepe` | Server-to-server | Verify PhonePe `X-VERIFY` HMAC header, mark order/quote `Paid`, generate 4-digit delivery OTP, notify customer via WhatsApp. |
| **Orders** | `GET /api/v1/orders` | `HomeOrders`, `HomeOrderTracking`, `HotelOrders` | List user orders; strip/mask sensitive fields; polling or Durable Object SSE for live `Out for delivery` / rider updates. |
| **Quotes** | `GET/POST /api/v1/quotes` | `CustomNewRequest`, `CustomMyQuotations`, `CustomQuoteDetail` | Submit custom event request (`Pending`), view quoted rates, trigger PhonePe payment for `Quoted` quote. |
| **Admin** | `ALL /api/v1/admin/*` | All 5 `nityabloom_admin_*` screens | Require `role === 'admin'` JWT middleware (or Cloudflare Access Zero Trust gate on `/admin/*`). Covers `/admin/orders`, `/admin/catalog`, `/admin/catalog/publish`, `/admin/pricing`, `/admin/quotes/:id`, `/admin/dispatch/assign`, `/admin/customers`, `/admin/upload` (R2 presigned/direct upload). |

---

## 5. Production Readiness Checklist for Backend Team

1. **Replace Mock Auth & Payments**
   - Remove hardcoded demo OTP (`1234`) acceptance on `nityabloom_otp_verification` once `/api/v1/auth/otp/verify` is live.
   - Replace `setTimeout` payment simulations in `HomeCheckout`, `HomeDeliverySlots`, `HomeMobileCheckout`, `HotelCheckout`, and `CustomQuoteDetail` with PhonePe callback verification.
2. **Server-Authoritative Totals & Stock**
   - Never accept `price` or `total` from client payloads (`addToCart` / `addOrder`). Resolve pack price + zone fee + slot fee on the Worker from D1 and verify `stock_status === 'in'`.
3. **Media Uploads (R2)**
   - In `nityabloom_admin_catalog`, FileReader currently previews images locally as base64 data URLs (`#drawer-img-input`). Wire this input to `POST /api/v1/admin/upload` storing objects in R2 and saving the CDN URL in `products.image_url`.
4. **Adapter Integration Pattern**
   - Keep `window.NityaBloomState` as the single UI interface: replace the `localStorage` read/write helpers inside `shared/nityabloom-state.js` with `fetch('/api/v1/...')` calls + optimistic local state updates so **none of the 29 HTML screen templates need structural rewrites**.
5. **Security & Compliance**
   - Enforce Cloudflare Access or Admin Role JWT on all `nityabloom_admin_*` API routes.
   - Add Cloudflare Turnstile widget to `nityabloom_login` to prevent OTP SMS/WhatsApp bombing.
   - Store PhonePe Merchant ID, Salt Key, WhatsApp Business Token, and JWT secret exclusively via `wrangler secret put`.
