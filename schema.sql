-- NityaBloom Cloudflare D1 (SQLite) Schema — Aligned with /api/v1/* & Frontend State
PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS webhook_events;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS delivery_tracking;
DROP TABLE IF EXISTS order_events;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS carts;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS quotes;
DROP TABLE IF EXISTS quotations;
DROP TABLE IF EXISTS product_pricing;
DROP TABLE IF EXISTS product_packs;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS riders;
DROP TABLE IF EXISTS delivery_slots;
DROP TABLE IF EXISTS delivery_zones;
DROP TABLE IF EXISTS zones;
DROP TABLE IF EXISTS otp_challenges;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS addresses;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',
  active_portal TEXT,
  zone_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  portal TEXT NOT NULL,
  label TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  address_line TEXT NOT NULL,
  pincode TEXT,
  zone_id INTEGER,
  lat REAL,
  lng REAL,
  gps_accuracy_m INTEGER
);
CREATE INDEX idx_addresses_user_portal ON addresses(user_id, portal);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  portal TEXT NOT NULL,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT NOT NULL,
  stock_status TEXT NOT NULL DEFAULT 'in',
  visibility TEXT NOT NULL DEFAULT 'visible',
  sort_order INTEGER DEFAULT 0
);
CREATE INDEX idx_products_portal ON products(portal, visibility, sort_order);

CREATE TABLE product_packs (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  pack_key TEXT NOT NULL,
  price_paise INTEGER NOT NULL,
  per_kg_paise INTEGER,
  is_default INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_packs_product ON product_packs(product_id);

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
  duty_status TEXT NOT NULL DEFAULT 'off',
  last_lat REAL,
  last_lng REAL,
  last_seen_at TEXT
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  portal TEXT NOT NULL,
  address_text TEXT NOT NULL,
  customer_lat REAL,
  customer_lng REAL,
  zone_label TEXT NOT NULL,
  slot_label TEXT NOT NULL,
  items_json TEXT NOT NULL,
  items_summary TEXT NOT NULL,
  total_paise INTEGER NOT NULL,
  payment_status TEXT NOT NULL,
  payment_txn_id TEXT,
  rider_id TEXT,
  rider_name TEXT DEFAULT 'Unassigned',
  rider_lat REAL,
  rider_lng REAL,
  eta_minutes INTEGER,
  delivery_otp TEXT,
  otp_attempts INTEGER DEFAULT 0,
  otp_status TEXT DEFAULT 'Pending verification',
  status_badge TEXT NOT NULL,
  date_iso TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_orders_user ON orders(user_id, created_at);
CREATE INDEX idx_orders_rider ON orders(rider_id, status_badge);

CREATE TABLE quotes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  title TEXT NOT NULL,
  delivery_label TEXT NOT NULL,
  address_text TEXT NOT NULL,
  customer_lat REAL,
  customer_lng REAL,
  status TEXT NOT NULL DEFAULT 'Pending',
  items_json TEXT NOT NULL,
  delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL DEFAULT 0,
  payment_txn_id TEXT,
  notes TEXT,
  rider_name TEXT DEFAULT 'Unassigned',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_quotes_user ON quotes(user_id, created_at);

CREATE TABLE carts (
  user_id TEXT NOT NULL,
  portal TEXT NOT NULL,
  items_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, portal)
);

-- ============================================================================
-- SEED DATA (BENGALURU ZONES, SLOTS, CATALOG, RIDERS & ADMIN)
-- ============================================================================

INSERT INTO users (id, name, phone, role, active_portal, zone_id, created_at) VALUES
  ('u-admin-1', 'NityaBloom Admin', '+919900111222', 'admin', 'admin', 1, '2026-12-01T00:00:00.000Z'),
  ('u-cust-1', 'Ramesh Nair', '+919845012345', 'customer', 'home', 1, '2026-12-01T00:00:00.000Z'),
  ('u-rider-1', 'Manjunath K.', '+919845511209', 'rider', NULL, 1, '2026-12-01T00:00:00.000Z'),
  ('u-rider-2', 'Suresh R.', '+919845188321', 'rider', NULL, 1, '2026-12-01T00:00:00.000Z'),
  ('u-rider-3', 'Prakash V.', '+919900145210', 'rider', NULL, 3, '2026-12-01T00:00:00.000Z'),
  ('u-rider-4', 'Raghavendra M.', '+919740077812', 'rider', NULL, 4, '2026-12-01T00:00:00.000Z');

INSERT INTO riders (id, name, phone, hub_name, vehicle_no, duty_status) VALUES
  ('r1', 'Manjunath K.', '+919845511209', 'Indiranagar Hub', 'KA-03-HK-4821', 'on'),
  ('r2', 'Suresh R.', '+919845188321', 'Koramangala Hub', 'KA-01-MJ-2204', 'on'),
  ('r3', 'Prakash V.', '+919900145210', 'Jayanagar Hub', 'KA-05-NB-9102', 'on'),
  ('r4', 'Raghavendra M.', '+919740077812', 'Whitefield Hub', 'KA-53-TW-1140', 'off');

INSERT INTO delivery_zones (id, portal, name, areas, fee_paise, hub_lat, hub_lng, rate_adjustment_pct) VALUES
  ('z1', 'home', 'Zone 1 — Indiranagar & Koramangala', 'Indiranagar, Koramangala, Domlur', 2900, 12.9718, 77.6412, 0),
  ('z2', 'home', 'Zone 2 — Malleswaram & Sadashivanagar', 'Malleswaram, Sadashivanagar, Rajajinagar', 3900, 13.0068, 77.5699, 2),
  ('z3', 'home', 'Zone 3 — Jayanagar & JP Nagar', 'Jayanagar, JP Nagar, BTM, Basavanagudi', 3900, 12.9299, 77.5838, 3),
  ('z4', 'home', 'Zone 4 — Whitefield & Marathahalli', 'Whitefield, Brookefield, Marathahalli', 5900, 12.9698, 77.7500, 5),
  ('z5', 'home', 'Zone 5 — HSR Layout & Electronic City', 'HSR Layout, Bommanahalli, Electronic City', 4900, 12.9121, 77.6446, 4),
  ('hz1', 'hotel', 'Zone 1 — Kitchen Hub', 'Koramangala, Indiranagar, MG Road, Ulsoor', 9200, 12.9352, 77.6245, 0),
  ('hz2', 'hotel', 'Zone 2 — Tech Corridor', 'Bellandur, Whitefield, Outer Ring Road', 14000, 12.9260, 77.6762, 2),
  ('cz1', 'custom', 'Bengaluru City Van', 'All BBMP limits', 25000, 12.9716, 77.5946, 0),
  ('cz2', 'custom', 'Outskirts & Resorts', 'Devanahalli, Kanakapura Rd, Mysore Rd', 55000, 13.1986, 77.7066, 5);

INSERT INTO delivery_slots (id, portal, name, window_label, fee_paise, enabled) VALUES
  ('s1', 'home', '30-40 min Express', 'Dispatched from nearest zone hub', 2900, 1),
  ('s2', 'home', 'Within 1 hour', 'Next scheduled neighbourhood run', 1500, 1),
  ('s3', 'home', 'Evening', '5:00 PM – 7:00 PM before evening aarti', 0, 1),
  ('s4', 'home', 'Night', '8:00 PM – 10:00 PM for next morning', 0, 1),
  ('hs1', 'hotel', 'Within 24 hours', 'Next morning 5:00 AM – 8:00 AM', 9200, 1),
  ('hs2', 'hotel', 'Within 48 hours', '48-hour morning dispatch', 4500, 1),
  ('hs3', 'hotel', 'Scheduled 3-day window', 'Tue / Thu / Sat 5:00 AM', 0, 1);

INSERT INTO products (id, portal, category, name, description, image_url, stock_status, visibility, sort_order) VALUES
  ('home:marigold', 'home', 'Flowers', 'Gendu Marigold', 'Bright orange morning-harvested Gendu Marigold blooms cut before dawn.', '../../images/prod_marigold.jpg', 'in', 'visible', 1),
  ('home:jasmine', 'home', 'Flowers', 'Madurai Malli Jasmine String', 'Hand-strung before 5:00 AM with tight white buds wrapped in banana leaf.', '../../images/prod_jasmine.jpg', 'in', 'visible', 2),
  ('home:tomato', 'home', 'Vegetables', 'Nati Tomato', 'Vine-ripened tangy Nati tomatoes harvested from Kolar farms.', '../../images/prod_tomato.jpg', 'in', 'visible', 3),
  ('home:banana', 'home', 'Fruits', 'Yelakki Banana', 'Sweet, thin-skinned Yelakki bananas for naivedyam and daily snacking.', '../../images/prod_banana.jpg', 'in', 'visible', 4),
  ('home:camphor', 'home', 'Pooja essentials', 'Bhimseni Camphor', '100% pure pine-derived Bhimseni camphor crystals.', '../../images/prod_camphor.jpg', 'out', 'visible', 5),
  ('hotel:onion', 'hotel', 'Vegetables', 'Nashik Red Onion', 'Graded dry red onions for commercial kitchens.', '../../images/prod_onion.jpg', 'in', 'visible', 1),
  ('hotel:potato', 'hotel', 'Vegetables', 'Kolar Potato', 'Washed medium-large cooking potatoes.', '../../images/prod_potato.jpg', 'in', 'visible', 2),
  ('hotel:tomato', 'hotel', 'Vegetables', 'Nati Tomato', '20 kg vented crate for kitchen prep.', '../../images/prod_tomato.jpg', 'in', 'visible', 3),
  ('hotel:banana', 'hotel', 'Fruits', 'Banana bunches', '10-dozen ripening-graded bunches.', '../../images/prod_banana.jpg', 'in', 'visible', 4),
  ('hotel:rice-flowers', 'hotel', 'Flowers', 'Rice flowers', 'Fresh temple & reception decor blooms.', '../../images/prod_rice_flowers.jpg', 'in', 'visible', 5),
  ('custom:marigold-garland', 'custom', 'Event Garlands', 'Gendu Marigold Garland (2m)', 'Thick 2-meter event garlands made to order.', '../../images/prod_marigold.jpg', 'in', 'visible', 1),
  ('custom:jasmine-string', 'custom', 'Event Garlands', 'Madurai Malli Jasmine String', 'Event-grade fresh jasmine strands.', '../../images/prod_jasmine.jpg', 'in', 'visible', 2),
  ('custom:camphor-bulk', 'custom', 'Bulk Pooja Kits', 'Bhimseni Camphor Bulk Pack', 'Temple & festival camphor packs.', '../../images/prod_camphor.jpg', 'in', 'visible', 3);

INSERT INTO product_packs (id, product_id, label, pack_key, price_paise, per_kg_paise, is_default) VALUES
  ('pk-hm-1', 'home:marigold', '250 g', '250g', 3500, NULL, 0),
  ('pk-hm-2', 'home:marigold', '500 g', '500g', 6500, NULL, 1),
  ('pk-hm-3', 'home:marigold', '1 kg', '1kg', 12000, NULL, 0),
  ('pk-hm-4', 'home:marigold', '2 kg', '2kg', 23000, NULL, 0),
  ('pk-hj-1', 'home:jasmine', '1 m String', '1m String', 12000, NULL, 1),
  ('pk-hj-2', 'home:jasmine', '250 g', '250g', 18500, NULL, 0),
  ('pk-hj-3', 'home:jasmine', '500 g', '500g', 35000, NULL, 0),
  ('pk-ht-1', 'home:tomato', '500 g', '500g', 2400, NULL, 0),
  ('pk-ht-2', 'home:tomato', '1 kg', '1kg', 4200, NULL, 1),
  ('pk-ht-3', 'home:tomato', '2 kg', '2kg', 8000, NULL, 0),
  ('pk-hb-1', 'home:banana', 'Bunch', 'Bunch', 8800, NULL, 1),
  ('pk-hb-2', 'home:banana', '500 g', '500g', 5200, NULL, 0),
  ('pk-hb-3', 'home:banana', '1 kg', '1kg', 9500, NULL, 0),
  ('pk-hc-1', 'home:camphor', '250 g', '250g', 14500, NULL, 1),
  ('pk-hc-2', 'home:camphor', '500 g', '500g', 28000, NULL, 0),
  ('pk-ho-1', 'hotel:onion', '25 kg bag', '25 kg bag', 75000, 3000, 1),
  ('pk-ho-2', 'hotel:onion', '50 kg sack', '50 kg sack', 140000, 2800, 0),
  ('pk-hp-1', 'hotel:potato', '30 kg bag', '30 kg bag', 66000, 2200, 1),
  ('pk-hp-2', 'hotel:potato', '50 kg sack', '50 kg sack', 105000, 2100, 0),
  ('pk-hto-1', 'hotel:tomato', 'Bulk crate', 'Bulk crate', 74000, 3700, 1),
  ('pk-hto-2', 'hotel:tomato', '25 kg crate', '25 kg crate', 87500, 3500, 0),
  ('pk-hba-1', 'hotel:banana', '10 dozen', '10 dozen', 95000, 9500, 1),
  ('pk-hba-2', 'hotel:banana', '20 dozen', '20 dozen', 180000, 9000, 0),
  ('pk-hrf-1', 'hotel:rice-flowers', 'Bulk crate', 'Bulk crate', 100000, 10000, 1),
  ('pk-hrf-2', 'hotel:rice-flowers', 'Double crate', 'Double crate', 190000, 9500, 0),
  ('pk-cmg-1', 'custom:marigold-garland', '1 garland', '1 garland', 14000, NULL, 1),
  ('pk-cmg-2', 'custom:marigold-garland', '25 pcs', '25 pcs', 350000, NULL, 0),
  ('pk-cjs-1', 'custom:jasmine-string', '1 m', '1 m', 9500, NULL, 1),
  ('pk-cjs-2', 'custom:jasmine-string', '40 m', '40 m', 380000, NULL, 0),
  ('pk-ccb-1', 'custom:camphor-bulk', '250 g pack', '250 g pack', 30000, NULL, 1),
  ('pk-ccb-2', 'custom:camphor-bulk', '1 kg', '1 kg', 115000, NULL, 0);
