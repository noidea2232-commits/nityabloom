import { Hono } from 'hono';
import { resolveProductPrice, resolveZoneByPincode, type ZoneRow } from '../lib/pricing';
import type { AppVariables, CategoryMode, Env } from '../types';

export const zoneRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const catalogRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

zoneRoutes.get('/', async (c) => {
  const mode = c.req.query('mode') as CategoryMode | undefined;
  const { results: zones } = await c.env.DB.prepare(
    `SELECT id, code, name, area, short_area, eta_label, default_address, pincodes_json, delivery_fee_paise, price_adjustment_pct, is_serviceable
     FROM zones WHERE is_serviceable = 1 ORDER BY id ASC`
  ).all<ZoneRow>();

  let slotsQuery = `SELECT id, slot_code, category_mode, label, window_text, fee_paise, is_enabled, sort_order
                    FROM delivery_slots WHERE is_enabled = 1`;
  const binds: unknown[] = [];
  if (mode && ['home', 'hotel', 'custom'].includes(mode)) {
    slotsQuery += ` AND category_mode = ?`;
    binds.push(mode);
  }
  slotsQuery += ` ORDER BY sort_order ASC, id ASC`;

  const { results: slots } = await c.env.DB.prepare(slotsQuery).bind(...binds).all();

  return c.json({
    zones: zones.map((z) => ({
      ...z,
      pincodes: JSON.parse(z.pincodes_json || '[]')
    })),
    slots
  });
});

zoneRoutes.post('/check-pincode', async (c) => {
  const body = await c.req.json<{ pincode?: string }>().catch(() => ({} as { pincode?: string }));
  const pincode = (body.pincode || '').trim();
  if (!/^\d{6}$/.test(pincode)) {
    return c.json({ serviceable: false, error: 'Please enter a valid 6-digit pincode' }, 400);
  }

  const zone = await resolveZoneByPincode(c.env.DB, pincode);
  if (!zone) {
    return c.json({
      serviceable: false,
      pincode,
      message: 'Outside current serviceable zones'
    });
  }

  return c.json({
    serviceable: true,
    pincode,
    zone: {
      id: zone.id,
      code: zone.code,
      name: zone.name,
      area: zone.area,
      short_area: zone.short_area,
      eta_label: zone.eta_label,
      delivery_fee_paise: zone.delivery_fee_paise
    }
  });
});

catalogRoutes.get('/', async (c) => {
  const modeParam = (c.req.query('mode') || 'home') as CategoryMode;
  const mode: CategoryMode = ['home', 'hotel', 'custom'].includes(modeParam) ? modeParam : 'home';
  const zoneId = c.req.query('zone_id') ? Number(c.req.query('zone_id')) : null;
  const slotId = c.req.query('slot_id') ? Number(c.req.query('slot_id')) : null;
  const category = c.req.query('category')?.trim() || '';
  const q = c.req.query('q')?.trim().toLowerCase() || '';

  let zoneAdjustmentPct = 0;
  if (zoneId) {
    const zone = await c.env.DB.prepare(`SELECT price_adjustment_pct FROM zones WHERE id = ?`)
      .bind(zoneId)
      .first<{ price_adjustment_pct: number }>();
    if (zone) zoneAdjustmentPct = zone.price_adjustment_pct;
  }

  let sql = `SELECT id, slug, name, short_name, category, category_mode, pack_label, unit, description, image_url
             FROM products WHERE is_visible = 1 AND category_mode = ?`;
  const binds: unknown[] = [mode];

  if (category && category.toLowerCase() !== 'all' && category.toLowerCase() !== 'all bulk') {
    sql += ` AND LOWER(category) = LOWER(?)`;
    binds.push(category);
  }

  sql += ` ORDER BY id ASC`;

  const { results: products } = await c.env.DB.prepare(sql).bind(...binds).all<{
    id: number;
    slug: string;
    name: string;
    short_name: string;
    category: string;
    category_mode: CategoryMode;
    pack_label: string;
    unit: string;
    description: string | null;
    image_url: string | null;
  }>();

  const filtered = q
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.pack_label.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      )
    : products;

  const enriched = await Promise.all(
    filtered.map(async (p) => {
      const pricing = await resolveProductPrice(c.env.DB, p.id, mode, zoneId, slotId, zoneAdjustmentPct);
      return {
        ...p,
        price_paise: pricing?.price_paise ?? 0,
        yesterday_price_paise: pricing?.yesterday_price_paise ?? null,
        per_kg_paise: pricing?.per_kg_paise ?? null,
        stock_qty: pricing?.stock_qty ?? 0,
        in_stock: pricing ? pricing.in_stock === 1 && pricing.stock_qty > 0 : false
      };
    })
  );

  return c.json({
    mode,
    zone_id: zoneId,
    slot_id: slotId,
    items: enriched
  });
});
