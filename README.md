# NityaBloom

Fresh flowers, pooja essentials, and farm produce delivered across Bengaluru—powered by **Cloudflare Workers**, **Hono**, **D1**, **KV**, **Durable Objects**, and **Workers Static Assets**.

Live Production URL: `https://nityabloom-production.nityabloom-worker.workers.dev`

---

## 1. Overview & Architecture

NityaBloom serves three distinct ordering modes from a single Cloudflare Worker (`src/index.ts`) and 29 Stitch UI screens (`index.html` + `stitch_ntiyabloom_2.0/`):

1. **Home (Daily Retail):** Retail packs (`250 g`, `500 g`, `1 kg`, `1 m String`), express & evening/night slots, and live order tracking.
2. **Hotel & Canteen (Bulk):** Commercial 25–30 kg bags and bulk crates, repeat ordering, and scheduled 24h/48h/3-day receiving-bay dispatch.
3. **Custom (Event & Temple Quotations):** Bespoke quotation requests, admin rate quoting, and PhonePe approval/payment.

### Cloudflare Stack
- **Hono API (`/api/v1/*`):** V8-isolate-compatible REST & WebSocket router.
- **Cloudflare Workers Static Assets (`ASSETS`):** Serves `index.html`, `shared/`, `images/`, and `stitch_ntiyabloom_2.0/` with `run_worker_first: ["/api/*"]`.
- **Cloudflare D1 (`DB` — `nityabloom-db`):** 10 normalized SQLite tables (`users`, `addresses`, `products`, `product_packs`, `delivery_zones`, `delivery_slots`, `riders`, `orders`, `quotes`, `carts`).
- **Cloudflare KV (`SESSIONS`):** 60-day session tokens, hashed OTP challenges (`300s` TTL), OTP rate-limit/cooldown keys, and portal catalog cache (`catalog:<portal>`).
- **Cloudflare Durable Objects (`ORDER_TRACKING` — `OrderTrackingRoom`):** Real-time WebSocket room per order computing Haversine distance, ETA, and progress.
- **Hourly Cron Trigger (`0 * * * *`):** Scrubs `rider_lat` / `rider_lng` on delivered orders older than 24 hours.

---

## 2. Project Structure

```text
├── index.html                  # Prototype viewer & iframe shell (29 screens)
├── shared/
│   └── nityabloom-state.js     # Unified window.NityaBloomState + /api/v1/* adapter
├── stitch_ntiyabloom_2.0/      # 29 Stitch UI screens (Home, Hotel, Custom, Admin)
├── images/                     # Product & route assets
├── src/
│   ├── index.ts                # Hono entrypoint, security headers, CORS, cron handler
│   ├── types.ts                # Env bindings & AuthUser types
│   ├── durable/
│   │   └── OrderTrackingRoom.ts# Durable Object for live GPS WebSocket telemetry
│   ├── lib/
│   │   ├── crypto.ts           # Web Crypto SHA-256, OTP/token/ID generators, secret guard
│   │   ├── phone.ts            # +91XXXXXXXXXX E.164 normalizer & admin phone parser
│   │   ├── phonepe.ts          # PhonePe PG v1 X-VERIFY signing & status client
│   │   ├── session.ts          # 60-day HttpOnly cookie + Bearer token auth middleware
│   │   └── whatsapp.ts         # WhatsApp Cloud API template dispatcher
│   └── routes/
│       ├── auth.ts             # /api/v1/auth/* & /api/v1/user/*
│       ├── catalog.ts          # /api/v1/zones, /slots, /catalog, /cart
│       ├── orders.ts           # /api/v1/orders, /quotes, /checkout/*, /webhooks/phonepe
│       ├── rider.ts            # /api/v1/rider/* (Delivery Partner App endpoints)
│       └── admin.ts            # /api/v1/admin/* (Role-protected operations)
├── tests/
│   └── e2e.test.ts             # Node native E2E & OWASP security regression suite
├── schema.sql                  # D1 SQLite schema & Bengaluru seed data
├── wrangler.jsonc              # Cloudflare Worker, D1, KV, DO & Cron configuration
└── WORKING.md                  # Architecture audit, phased checklist & security log
```

---

## 3. Local Setup & Development

```powershell
# 1. Install dependencies
npm install

# 2. Configure local environment variables
Copy-Item .dev.vars.example .dev.vars

# 3. Initialize local D1 database
npx wrangler d1 execute nityabloom-db --local --file=./schema.sql

# 4. Start local Worker + Static Assets dev server
npm run dev

# 5. Typecheck & run automated E2E + OWASP security tests
npm run typecheck
npm run test:e2e
```

---

## 4. Production Deployment & Secrets

```powershell
# 1. Apply schema to remote D1 (initial setup / clean reset)
npx wrangler d1 execute nityabloom-db --remote --file=./schema.sql

# 2. Set required production secrets
npx wrangler secret put SESSION_SECRET --env production
npx wrangler secret put ADMIN_PHONES --env production
npx wrangler secret put RIDER_APP_KEY --env production
npx wrangler secret put GOOGLE_MAPS_API_KEY --env production
npx wrangler secret put TURNSTILE_SECRET_KEY --env production
npx wrangler secret put WHATSAPP_API_URL --env production
npx wrangler secret put WHATSAPP_API_TOKEN --env production
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID --env production
npx wrangler secret put WHATSAPP_OTP_TEMPLATE --env production
npx wrangler secret put PHONEPE_MERCHANT_ID --env production
npx wrangler secret put PHONEPE_SALT_KEY --env production
npx wrangler secret put PHONEPE_SALT_INDEX --env production
npx wrangler secret put PHONEPE_BASE_URL --env production
npx wrangler secret put PHONEPE_CALLBACK_URL --env production
npx wrangler secret put PHONEPE_REDIRECT_URL --env production

# 3. Deploy Worker, Durable Object & Static Assets
npx wrangler deploy --env production
```

### Custom Domain (`nityabloom.in`), WhatsApp & R2 Readiness
1. **`nityabloom.in` Domain:** In Cloudflare Dashboard → **Workers & Pages → `nityabloom-production` → Settings → Domains & Routes**, add `nityabloom.in` and `www.nityabloom.in` (CORS already allowlists both origins).
2. **WhatsApp Cloud API:** After MSME verification is approved, set `WHATSAPP_API_URL`, `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and `WHATSAPP_OTP_TEMPLATE`.
3. **Rider APK Key:** Set `RIDER_APP_KEY` so `/api/v1/rider/*` enforces `X-Rider-App-Key` alongside Rider Bearer auth.
4. **Google Maps:** Set `GOOGLE_MAPS_API_KEY` (served safely via `GET /api/v1/config`) to switch tracking screens from the SVG route fallback to live Google Maps markers.
5. **Cloudflare R2 (`BUCKET`):** Deferred until a billing card is added on the Cloudflare account to activate R2; `POST /api/v1/admin/upload` falls back cleanly without R2.

---

## 5. API Reference Summary (`/api/v1/*`)

| Group | Endpoints | Auth |
|---|---|---|
| **Health** | `GET /api/health`, `GET /api/v1/health` | Public |
| **Auth** | `POST /api/v1/auth/otp/send`, `POST /api/v1/auth/otp/verify`, `GET /api/v1/auth/me`, `POST /api/v1/auth/logout` | Public / Session |
| **User** | `POST /api/v1/user/portal`, `POST /api/v1/user/zone`, `GET/POST /api/v1/user/addresses` | Customer / Session |
| **Catalog** | `GET /api/v1/zones`, `GET /api/v1/slots`, `GET /api/v1/catalog` | Public (KV-cached) |
| **Cart** | `GET /api/v1/cart`, `PUT /api/v1/cart` | Session |
| **Checkout & Webhook** | `POST /api/v1/checkout/phonepe-init`, `GET /api/v1/checkout/phonepe-return`, `POST /api/v1/webhooks/phonepe` | Session / `X-VERIFY` |
| **Orders & Tracking** | `GET /api/v1/orders`, `GET /api/v1/orders/:orderId`, `GET /api/v1/orders/:orderId/track` (HTTP + WS) | Owner / Rider / Admin |
| **Quotes** | `POST /api/v1/quotes`, `GET /api/v1/quotes`, `GET /api/v1/quotes/:quoteId` | Owner |
| **Rider** | `GET /api/v1/rider/orders`, `POST /api/v1/rider/duty`, `POST /api/v1/rider/orders/:id/accept`, `.../location`, `.../verify-otp` | Rider (`Bearer` or Cookie) |
| **Admin** | `GET /api/v1/admin/orders`, `.../assign-rider`, `.../status`, `GET/POST /api/v1/admin/catalog*`, `/pricing/publish`, `/zones`, `/slots`, `/quotes*`, `/riders`, `/customers` | Admin Role |

---

## 6. OWASP Security Architecture & Hardening

- **A01 — Broken Access Control & Anti-IDOR:** Every protected route derives identity from the verified KV session (`requireAuth`, `requireRider`, `requireAdmin`), never trusting client-supplied `user_id` or `role`. `GET /api/v1/orders/:orderId/track` (HTTP + WebSocket) enforces owner/assigned-rider/admin authorization. `delivery_otp` is omitted from `GET /api/v1/rider/orders` and masked in `GET /api/v1/admin/orders`. Rider GPS pings require `duty_status === 'on'`, active assignment, and non-delivered status, and coordinates are wiped (`NULL`) upon delivery.
- **A02 — Cryptographic Failures & Secrets Hygiene:** OTPs, session tokens, and order IDs use `crypto.getRandomValues` and Web Crypto `SHA-256` with constant-time comparison (`constantTimeEqual`). Production fails closed if `SESSION_SECRET` is `< 32` characters. `.dev.vars`, `.env*`, `.wrangler/`, and `node_modules/` are gitignored.
- **A03 — Injection & Server-Side Pricing:** All D1 queries use parameterized `.prepare(...).bind(...)` bindings with zero SQL string interpolation. Inputs are validated (E.164 `+91XXXXXXXXXX`, 4-digit OTP, bounded quantities/coordinates, allow-listed order statuses), and all prices and fees are recomputed server-side in paise from D1.
- **A04 — Webhook & Business Logic Integrity:** PhonePe S2S callbacks verify `X-VERIFY` SHA-256 signatures before mutating state (`401` on failure), validate payment amount against `orders.total_paise`, enforce idempotent `Paid` transitions, and block reverting `Delivered` orders.
- **A05 & A07 — Misconfiguration, Auth & Rate Limiting:** Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy: geolocation=(self)`, HTTPS `HSTS`) and origin-allowlisted CORS (`Vary: Origin`, no `*` with credentials). Sessions use `HttpOnly; SameSite=Lax; Path=/; Secure` (on HTTPS). OTP send/verify enforces KV cooldowns, 15-minute rate limits, 5-attempt lockouts, Turnstile verification (when configured), and strict suppression of `dev_otp` outside `development`.
- **A09 & A10 — Safe Errors & Outbound Timeouts:** `onError` returns sanitized `{ error, code }` JSON without leaking stack traces or SQLite internals. All outbound `fetch()` calls (WhatsApp, PhonePe, Turnstile) enforce `AbortSignal.timeout(...)`.
