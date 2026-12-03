-- NityaBloom Cloudflare D1 (SQLite) Schema
-- Compatible with Cloudflare D1 SQLite & Workers V8 isolate runtime

PRAGMA foreign_keys = ON;

-- ============================================================================
-- 1. USERS, OTP CHALLENGES & 60-DAY SESSIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone_e164 TEXT NOT NULL UNIQUE CHECK (length(phone_e164) = 13 AND phone_e164 LIKE '+91%'),
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'rider', 'admin')),
  category_mode TEXT NOT NULL DEFAULT 'home' CHECK (category_mode IN ('home', 'hotel', 'custom')),
  default_zone_id INTEGER,
  saved_address_json TEXT, -- JSON array of saved addresses
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone_e164 TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'login' CHECK (purpose IN ('login', 'phone_verify')),
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_otp_phone_active ON otp_challenges(phone_e164, expires_at);

CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL, -- Set to +60 days on creation
  revoked_at TEXT,
  user_agent TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- ============================================================================
-- 2. ZONES & DELIVERY SLOTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS zones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE, -- e.g. 'zone-1'
  name TEXT NOT NULL,        -- e.g. 'Zone 1'
  area TEXT NOT NULL,        -- e.g. 'Indiranagar & Koramangala'
  short_area TEXT NOT NULL,  -- e.g. 'Indiranagar, 560038'
  eta_label TEXT NOT NULL,   -- e.g. '30–40 min Express'
  default_address TEXT NOT NULL,
  pincodes_json TEXT NOT NULL DEFAULT '[]',
  delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
  price_adjustment_pct REAL NOT NULL DEFAULT 0.0,
  is_serviceable INTEGER NOT NULL DEFAULT 1 CHECK (is_serviceable IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS delivery_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_code TEXT NOT NULL UNIQUE, -- e.g. 'home_express_30', 'hotel_24h'
  category_mode TEXT NOT NULL CHECK (category_mode IN ('home', 'hotel', 'custom')),
  label TEXT NOT NULL,
  window_text TEXT NOT NULL,
  fee_paise INTEGER NOT NULL DEFAULT 0,
  is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_slots_mode ON delivery_slots(category_mode, is_enabled);

-- ============================================================================
-- 3. PRODUCTS & DYNAMIC PRICING (BY MODE, ZONE, SLOT)
-- ============================================================================

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE, -- e.g. 'home:jasmine', 'hotel:onion'
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  category TEXT NOT NULL,    -- 'Flowers', 'Vegetables', 'Fruits', 'Pooja essentials'
  category_mode TEXT NOT NULL CHECK (category_mode IN ('home', 'hotel', 'custom')),
  pack_label TEXT NOT NULL,  -- e.g. '1m String', '25 kg bag'
  unit TEXT NOT NULL,        -- e.g. 'string', 'kg', 'bag', 'crate', 'bunch'
  description TEXT,
  image_url TEXT,
  is_visible INTEGER NOT NULL DEFAULT 1 CHECK (is_visible IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_products_mode_cat ON products(category_mode, category, is_visible);

CREATE TABLE IF NOT EXISTS product_pricing (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  category_mode TEXT NOT NULL CHECK (category_mode IN ('home', 'hotel', 'custom')),
  zone_id INTEGER REFERENCES zones(id) ON DELETE CASCADE,         -- NULL = base rate across zones
  slot_id INTEGER REFERENCES delivery_slots(id) ON DELETE CASCADE,-- NULL = slot-agnostic rate
  price_paise INTEGER NOT NULL,
  yesterday_price_paise INTEGER,
  per_kg_paise INTEGER,
  stock_qty INTEGER NOT NULL DEFAULT 0,
  in_stock INTEGER NOT NULL DEFAULT 1 CHECK (in_stock IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pricing_unique
  ON product_pricing(product_id, category_mode, COALESCE(zone_id, 0), COALESCE(slot_id, 0));

-- ============================================================================
-- 4. CUSTOM QUOTATIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS quotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_number TEXT NOT NULL UNIQUE, -- e.g. 'NB-Q-2042'
  user_id INTEGER NOT NULL REFERENCES users(id),
  zone_id INTEGER REFERENCES zones(id),
  delivery_date TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  items_json TEXT NOT NULL, -- JSON array of { name, qty, unit, notes, rate_paise }
  delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
  subtotal_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'quoted', 'approved', 'paid', 'cancelled', 'expired')),
  valid_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_quotations_user_status ON quotations(user_id, status);

-- ============================================================================
-- 5. RIDERS
-- ============================================================================

CREATE TABLE IF NOT EXISTS riders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone_e164 TEXT NOT NULL UNIQUE,
  hub_name TEXT NOT NULL,
  zone_id INTEGER REFERENCES zones(id),
  vehicle_type TEXT NOT NULL DEFAULT '2W-EV',
  capacity_kg INTEGER NOT NULL DEFAULT 40,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'suspended')),
  is_on_duty INTEGER NOT NULL DEFAULT 0 CHECK (is_on_duty IN (0, 1)),
  last_lat REAL,
  last_lng REAL,
  last_location_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_riders_duty_zone ON riders(is_on_duty, zone_id);

-- ============================================================================
-- 6. ORDERS, ORDER ITEMS, EVENTS & DELIVERY TRACKING
-- ============================================================================

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number TEXT NOT NULL UNIQUE CHECK (length(order_number) >= 16 AND order_number LIKE 'NB-________-____%'),
  user_id INTEGER NOT NULL REFERENCES users(id),
  category_mode TEXT NOT NULL CHECK (category_mode IN ('home', 'hotel', 'custom')),
  zone_id INTEGER REFERENCES zones(id),
  slot_id INTEGER REFERENCES delivery_slots(id),
  quotation_id INTEGER REFERENCES quotations(id),
  rider_id INTEGER REFERENCES riders(id),
  delivery_address_json TEXT NOT NULL,
  pincode TEXT NOT NULL,
  subtotal_paise INTEGER NOT NULL,
  delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (
    status IN ('pending_payment', 'paid', 'confirmed', 'assigned', 'accepted', 'out_for_delivery', 'delivered', 'cancelled', 'failed')
  ),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_rider ON orders(rider_id, status);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id),
  item_name TEXT NOT NULL,
  pack_label TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  unit_price_paise INTEGER NOT NULL,
  line_total_paise INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'rider', 'admin', 'system', 'webhook')),
  actor_id TEXT,
  payload_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id, created_at);

CREATE TABLE IF NOT EXISTS delivery_tracking (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  tracking_token TEXT NOT NULL UNIQUE, -- Unguessable random token (e.g. 32-byte hex/base64url)
  rider_id INTEGER REFERENCES riders(id),
  otp_hash TEXT NOT NULL,              -- Hashed 4-digit doorstep handover OTP
  otp_verified_at TEXT,
  current_lat REAL,                    -- Wiped to NULL on delivery
  current_lng REAL,                    -- Wiped to NULL on delivery
  last_ping_at TEXT,
  gps_locked INTEGER NOT NULL DEFAULT 0 CHECK (gps_locked IN (0, 1)), -- Set to 1 on delivery
  delivered_at TEXT,
  expires_at TEXT,                     -- Set to delivered_at + 24 hours
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_tracking_token ON delivery_tracking(tracking_token);

-- ============================================================================
-- 7. PAYMENTS, WEBHOOK IDEMPOTENCY & WHATSAPP NOTIFICATIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  quotation_id INTEGER REFERENCES quotations(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'phonepe',
  merchant_txn_id TEXT NOT NULL UNIQUE,
  provider_txn_id TEXT,
  amount_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated', 'pending', 'completed', 'failed', 'refunded')),
  raw_response_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

CREATE TABLE IF NOT EXISTS webhook_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  processed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  phone_e164 TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  template_name TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  provider_msg_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'delivered', 'failed')),
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_notifications_phone ON notifications(phone_e164, created_at);

-- ============================================================================
-- 8. SEED DATA (GROUNDED IN REPOSITORY PROTOTYPE)
-- ============================================================================

INSERT OR IGNORE INTO zones (id, code, name, area, short_area, eta_label, default_address, pincodes_json, delivery_fee_paise, price_adjustment_pct, is_serviceable) VALUES
  (1, 'zone-1', 'Zone 1', 'Indiranagar & Koramangala', 'Indiranagar, 560038', '30–40 min Express', '12th Main, HAL 2nd Stage, Indiranagar, Bengaluru 560038', '["560038","560008","560034","560095"]', 2900, 0.0, 1),
  (2, 'zone-2', 'Zone 2', 'Malleswaram & Sadashivanagar', 'Malleswaram, 560003', '35–45 min Morning Dispatch', '8th Cross, Sampige Road, Malleswaram, Bengaluru 560003', '["560003","560080","560055"]', 2900, 0.0, 1),
  (3, 'zone-3', 'Zone 3', 'Jayanagar & JP Nagar', 'Jayanagar, 560011', '35–45 min Morning Dispatch', '28th Main, 4th Block, Jayanagar, Bengaluru 560011', '["560011","560041","560078"]', 2900, 0.0, 1),
  (4, 'zone-4', 'Zone 4', 'Whitefield & Marathahalli', 'Whitefield, 560066', '45–60 min Hub Express', 'ITPL Main Road, Brookefield, Whitefield, Bengaluru 560066', '["560066","560037","560048"]', 3900, 5.0, 1),
  (5, 'zone-5', 'Zone 5', 'HSR Layout & Electronic City', 'HSR Layout, 560102', '40–55 min Morning Dispatch', '27th Main, Sector 1, HSR Layout, Bengaluru 560102', '["560102","560100"]', 3500, 2.0, 1);

INSERT OR IGNORE INTO delivery_slots (id, slot_code, category_mode, label, window_text, fee_paise, is_enabled, sort_order) VALUES
  (1, 'home_express_30', 'home', '30–40 min Express', 'Dispatched immediately from nearest hub', 2900, 1, 1),
  (2, 'home_within_1h', 'home', 'Within 1 hour', 'Next scheduled neighbourhood run', 1500, 1, 2),
  (3, 'home_evening', 'home', 'Evening (5–7 PM)', 'Before evening aarti', 0, 1, 3),
  (4, 'home_night', 'home', 'Night (8–10 PM)', 'For next morning pooja', 0, 1, 4),
  (5, 'hotel_24h', 'hotel', 'Within 24 hours', 'Next-morning receiving bay dispatch', 0, 1, 1),
  (6, 'hotel_48h', 'hotel', 'Within 48 hours', 'Scheduled bulk crate delivery', 0, 1, 2),
  (7, 'hotel_3day', 'hotel', 'Scheduled 3-day window', 'Recurring contract dispatch', 0, 1, 3),
  (8, 'custom_morning', 'custom', 'Custom Morning Slot', '5:00 AM – 7:00 AM mandapam/event delivery', 25000, 1, 1);

INSERT OR IGNORE INTO products (id, slug, name, short_name, category, category_mode, pack_label, unit, description, image_url, is_visible) VALUES
  (1, 'home:jasmine', 'Madurai Malli Jasmine String', 'Jasmine string', 'Flowers', 'home', '1m String', 'string', 'Fresh morning Madurai Malli string.', '../../images/home_shop_jasmine.jpg', 1),
  (2, 'home:marigold', 'Gendu Marigold', 'Gendu Marigold', 'Flowers', 'home', '500 g', 'g', 'Bright orange marigold loose flowers.', '../../images/home_shop_marigold.jpg', 1),
  (3, 'home:tomato', 'Nati Tomato', 'Nati Tomato', 'Vegetables', 'home', '1 kg', 'kg', 'Farm-fresh Nati tomatoes.', '../../images/home_shop_tomato.jpg', 1),
  (4, 'home:banana', 'Yelakki Banana', 'Yelakki Banana', 'Fruits', 'home', 'Bunch', 'bunch', 'Sweet Yelakki banana bunch.', '../../images/home_shop_banana.jpg', 1),
  (5, 'home:camphor', 'Bhimseni Camphor', 'Bhimseni Camphor', 'Pooja essentials', 'home', '100 g', 'g', 'Pure Bhimseni pooja camphor.', '../../images/home_shop_camphor.jpg', 1),
  (6, 'hotel:onion', 'Nashik Red Onion', 'Nashik Red Onion', 'Vegetables', 'hotel', '25 kg bag', 'bag', 'Grade-A kitchen bulk 25 kg bag.', '../../images/prod_onion.jpg', 1),
  (7, 'hotel:potato', 'Kolar Potato', 'Kolar Potato', 'Vegetables', 'hotel', '30 kg bag', 'bag', 'Washed bulk 30 kg sack.', '../../images/prod_potato.jpg', 1),
  (8, 'hotel:tomato', 'Nati Tomato (Bulk Crate)', 'Nati Tomato', 'Vegetables', 'hotel', 'Bulk crate', 'crate', '20 kg bulk kitchen crate.', '../../images/prod_tomato.jpg', 1);

INSERT OR IGNORE INTO product_pricing (product_id, category_mode, zone_id, slot_id, price_paise, yesterday_price_paise, per_kg_paise, stock_qty, in_stock) VALUES
  (1, 'home', NULL, NULL, 12000, 11000, NULL, 80, 1),
  (2, 'home', NULL, NULL, 6500, 6000, 13000, 120, 1),
  (3, 'home', NULL, NULL, 4800, 5200, 4800, 150, 1),
  (4, 'home', NULL, NULL, 8800, 8200, NULL, 90, 1),
  (5, 'home', NULL, NULL, 14500, 14500, NULL, 60, 1),
  (6, 'hotel', NULL, NULL, 75000, 72000, 3000, 45, 1),
  (7, 'hotel', NULL, NULL, 66000, 65000, 2200, 40, 1),
  (8, 'hotel', NULL, NULL, 74000, 76000, 3700, 30, 1);

INSERT OR IGNORE INTO users (id, phone_e164, full_name, role, category_mode, default_zone_id) VALUES
  (1, '+919845012345', 'Ramesh Nair', 'customer', 'home', 1),
  (2, '+919900111222', 'NityaBloom Admin', 'admin', 'home', 1),
  (3, '+919845099001', 'Manjunath K.', 'rider', 'home', 1),
  (4, '+919845099002', 'Suresh R.', 'rider', 'home', 1),
  (5, '+919845099003', 'Prakash V.', 'rider', 'home', 3);

INSERT OR IGNORE INTO riders (id, user_id, full_name, phone_e164, hub_name, zone_id, vehicle_type, capacity_kg, approval_status, is_on_duty) VALUES
  (1, 3, 'Manjunath K.', '+919845099001', 'Indiranagar Hub', 1, '2W-EV', 40, 'approved', 1),
  (2, 4, 'Suresh R.', '+919845099002', 'Koramangala Hub', 1, '2W-EV', 40, 'approved', 1),
  (3, 5, 'Prakash V.', '+919845099003', 'Jayanagar Hub', 3, '3W-Cargo', 150, 'approved', 1);
