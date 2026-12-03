import type { CategoryMode } from '../types';

export interface ZoneRow {
  id: number;
  code: string;
  name: string;
  area: string;
  short_area: string;
  eta_label: string;
  default_address: string;
  pincodes_json: string;
  delivery_fee_paise: number;
  price_adjustment_pct: number;
  is_serviceable: number;
}

export interface SlotRow {
  id: number;
  slot_code: string;
  category_mode: CategoryMode;
  label: string;
  window_text: string;
  fee_paise: number;
  is_enabled: number;
  sort_order: number;
}

export interface OrderLineRequest {
  product_id?: number;
  slug?: string;
  qty: number;
}

export interface ResolvedOrderItem {
  product_id: number;
  slug: string;
  item_name: string;
  pack_label: string;
  qty: number;
  unit_price_paise: number;
  line_total_paise: number;
}

export interface OrderPricingResult {
  zone: ZoneRow;
  slot: SlotRow;
  items: ResolvedOrderItem[];
  subtotal_paise: number;
  delivery_fee_paise: number;
  total_paise: number;
}

export async function resolveZoneByPincode(db: D1Database, pincode: string): Promise<ZoneRow | null> {
  const clean = pincode.trim();
  if (!/^\d{6}$/.test(clean)) return null;

  const { results } = await db
    .prepare(`SELECT * FROM zones WHERE is_serviceable = 1`)
    .all<ZoneRow>();

  for (const z of results) {
    try {
      const pins = JSON.parse(z.pincodes_json) as string[];
      if (Array.isArray(pins) && pins.includes(clean)) {
        return z;
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return null;
}

/**
 * Resolve dynamic price for a single product in (mode, zone_id, slot_id).
 * Priority: exact (zone+slot) -> (zone+NULL) -> (NULL+slot) -> base (NULL+NULL),
 * then applies zone price_adjustment_pct if falling back to base rate.
 */
export async function resolveProductPrice(
  db: D1Database,
  productId: number,
  mode: CategoryMode,
  zoneId: number | null,
  slotId: number | null,
  zoneAdjustmentPct = 0
): Promise<{
  price_paise: number;
  yesterday_price_paise: number | null;
  per_kg_paise: number | null;
  stock_qty: number;
  in_stock: number;
} | null> {
  const { results } = await db
    .prepare(
      `SELECT zone_id, slot_id, price_paise, yesterday_price_paise, per_kg_paise, stock_qty, in_stock
       FROM product_pricing
       WHERE product_id = ? AND category_mode = ?
         AND (zone_id IS NULL OR zone_id = ?)
         AND (slot_id IS NULL OR slot_id = ?)`
    )
    .bind(productId, mode, zoneId, slotId)
    .all<{
      zone_id: number | null;
      slot_id: number | null;
      price_paise: number;
      yesterday_price_paise: number | null;
      per_kg_paise: number | null;
      stock_qty: number;
      in_stock: number;
    }>();

  if (!results.length) return null;

  // Pick most specific match
  results.sort((a, b) => {
    const scoreA = (a.zone_id !== null ? 2 : 0) + (a.slot_id !== null ? 1 : 0);
    const scoreB = (b.zone_id !== null ? 2 : 0) + (b.slot_id !== null ? 1 : 0);
    return scoreB - scoreA;
  });

  const best = results[0];
  let finalPrice = best.price_paise;
  if (best.zone_id === null && zoneAdjustmentPct !== 0) {
    finalPrice = Math.round(finalPrice * (1 + zoneAdjustmentPct / 100));
  }

  return {
    price_paise: finalPrice,
    yesterday_price_paise: best.yesterday_price_paise,
    per_kg_paise: best.per_kg_paise,
    stock_qty: best.stock_qty,
    in_stock: best.in_stock
  };
}

export async function computeOrderPricing(
  db: D1Database,
  params: {
    mode: CategoryMode;
    zoneId?: number | null;
    pincode: string;
    slotId: number;
    items: OrderLineRequest[];
  }
): Promise<{ ok: true; data: OrderPricingResult } | { ok: false; status: number; error: string }> {
  if (!params.items || params.items.length === 0) {
    return { ok: false, status: 400, error: 'Order must contain at least one item' };
  }

  let zone: ZoneRow | null = null;
  if (params.zoneId) {
    zone = await db
      .prepare(`SELECT * FROM zones WHERE id = ? AND is_serviceable = 1`)
      .bind(params.zoneId)
      .first<ZoneRow>();
  } else {
    zone = await resolveZoneByPincode(db, params.pincode);
  }

  if (!zone) {
    return { ok: false, status: 400, error: 'Delivery address/pincode is outside serviceable zones' };
  }

  const slot = await db
    .prepare(`SELECT * FROM delivery_slots WHERE id = ? AND category_mode = ? AND is_enabled = 1`)
    .bind(params.slotId, params.mode)
    .first<SlotRow>();

  if (!slot) {
    return { ok: false, status: 400, error: 'Selected delivery slot is unavailable for this mode' };
  }

  const resolvedItems: ResolvedOrderItem[] = [];
  let subtotal_paise = 0;

  for (const line of params.items) {
    const qty = Number(line.qty);
    if (!Number.isInteger(qty) || qty <= 0) {
      return { ok: false, status: 400, error: 'Item quantity must be a positive integer' };
    }

    const product = line.product_id
      ? await db
          .prepare(`SELECT id, slug, name, pack_label, category_mode, is_visible FROM products WHERE id = ?`)
          .bind(line.product_id)
          .first<{ id: number; slug: string; name: string; pack_label: string; category_mode: string; is_visible: number }>()
      : await db
          .prepare(`SELECT id, slug, name, pack_label, category_mode, is_visible FROM products WHERE slug = ?`)
          .bind(line.slug || '')
          .first<{ id: number; slug: string; name: string; pack_label: string; category_mode: string; is_visible: number }>();

    if (!product || !product.is_visible || product.category_mode !== params.mode) {
      return { ok: false, status: 400, error: `Product ${line.slug || line.product_id} is unavailable in ${params.mode} mode` };
    }

    const pricing = await resolveProductPrice(db, product.id, params.mode, zone.id, slot.id, zone.price_adjustment_pct);
    if (!pricing || !pricing.in_stock || pricing.stock_qty < qty) {
      return { ok: false, status: 400, error: `Insufficient stock for ${product.name}` };
    }

    const lineTotal = pricing.price_paise * qty;
    subtotal_paise += lineTotal;
    resolvedItems.push({
      product_id: product.id,
      slug: product.slug,
      item_name: product.name,
      pack_label: product.pack_label,
      qty,
      unit_price_paise: pricing.price_paise,
      line_total_paise: lineTotal
    });
  }

  // Delivery fee = slot fee if > 0 else zone base fee (hotel/evening/night free slots can be 0)
  const delivery_fee_paise = slot.fee_paise > 0 ? slot.fee_paise : (params.mode === 'home' && (slot.slot_code === 'home_evening' || slot.slot_code === 'home_night') ? 0 : zone.delivery_fee_paise);
  const total_paise = subtotal_paise + delivery_fee_paise;

  return {
    ok: true,
    data: {
      zone,
      slot,
      items: resolvedItems,
      subtotal_paise,
      delivery_fee_paise,
      total_paise
    }
  };
}
