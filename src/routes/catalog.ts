import { Hono } from 'hono';
import { requireAuth } from '../lib/session';
import type { AppVariables, Env } from '../types';

export const catalogRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const zoneRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const slotRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const cartRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

zoneRoutes.get('/', async (c) => {
  const portal = c.req.query('portal');
  const { results } = portal
    ? await c.env.DB.prepare(`SELECT * FROM delivery_zones WHERE portal = ? ORDER BY id ASC`).bind(portal).all()
    : await c.env.DB.prepare(`SELECT * FROM delivery_zones ORDER BY portal ASC, id ASC`).all();

  return c.json({ zones: results });
});

slotRoutes.get('/', async (c) => {
  const portal = c.req.query('portal');
  const { results } = portal
    ? await c.env.DB.prepare(`SELECT * FROM delivery_slots WHERE portal = ? AND enabled = 1 ORDER BY id ASC`).bind(portal).all()
    : await c.env.DB.prepare(`SELECT * FROM delivery_slots WHERE enabled = 1 ORDER BY portal ASC, id ASC`).all();

  return c.json({ slots: results });
});

export async function buildPortalCatalog(db: D1Database, portal: string) {
  const { results: products } = await db
    .prepare(
      `SELECT * FROM products WHERE portal = ? AND visibility = 'visible' ORDER BY sort_order ASC, id ASC`
    )
    .bind(portal)
    .all<{
      id: string;
      portal: string;
      category: string;
      name: string;
      description: string | null;
      image_url: string;
      stock_status: string;
      visibility: string;
      sort_order: number;
    }>();

  const { results: packs } = await db
    .prepare(
      `SELECT pp.* FROM product_packs pp
       JOIN products p ON p.id = pp.product_id
       WHERE p.portal = ?`
    )
    .bind(portal)
    .all<{
      id: string;
      product_id: string;
      label: string;
      pack_key: string;
      price_paise: number;
      per_kg_paise: number | null;
      is_default: number;
    }>();

  const packsByProduct = new Map<string, typeof packs>();
  for (const pk of packs) {
    const list = packsByProduct.get(pk.product_id) || [];
    list.push(pk);
    packsByProduct.set(pk.product_id, list);
  }

  const categories = Array.from(new Set(products.map((p) => p.category)));
  const items = products.map((p) => {
    const pks = packsByProduct.get(p.id) || [];
    return {
      id: p.id,
      clientId: p.id,
      name: p.name,
      category: p.category,
      img: p.image_url,
      desc: p.description || '',
      stock: p.stock_status,
      vis: p.visibility,
      packs: pks.map((pk) => ({
        label: pk.label,
        packKey: pk.pack_key,
        price: Math.round(pk.price_paise / 100),
        price_paise: pk.price_paise,
        perKg: pk.per_kg_paise ? Math.round(pk.per_kg_paise / 100) : undefined,
        default: pk.is_default === 1
      }))
    };
  });

  return { portal, categories, items };
}

catalogRoutes.get('/', async (c) => {
  const portal = c.req.query('portal');
  if (portal && ['home', 'hotel', 'custom'].includes(portal)) {
    const cacheKey = `catalog:${portal}`;
    const cached = await c.env.SESSIONS.get(cacheKey);
    if (cached) {
      return c.json(JSON.parse(cached));
    }
    const data = await buildPortalCatalog(c.env.DB, portal);
    await c.env.SESSIONS.put(cacheKey, JSON.stringify(data), { expirationTtl: 300 });
    return c.json(data);
  }

  const [home, hotel, custom] = await Promise.all([
    buildPortalCatalog(c.env.DB, 'home'),
    buildPortalCatalog(c.env.DB, 'hotel'),
    buildPortalCatalog(c.env.DB, 'custom')
  ]);
  return c.json({ home, hotel, custom });
});

cartRoutes.use('*', requireAuth);

cartRoutes.get('/', async (c) => {
  const user = c.get('user')!;
  const portal = c.req.query('portal');
  if (portal) {
    const row = await c.env.DB.prepare(`SELECT items_json, updated_at FROM carts WHERE user_id = ? AND portal = ?`)
      .bind(user.id, portal)
      .first<{ items_json: string; updated_at: string }>();
    return c.json({
      portal,
      items: row ? JSON.parse(row.items_json) : {}
    });
  }

  const { results } = await c.env.DB.prepare(`SELECT portal, items_json FROM carts WHERE user_id = ?`)
    .bind(user.id)
    .all<{ portal: string; items_json: string }>();

  const merged: Record<string, unknown> = {};
  for (const r of results) {
    try {
      Object.assign(merged, JSON.parse(r.items_json));
    } catch {
      // ignore
    }
  }
  return c.json({ items: merged });
});

cartRoutes.put('/', async (c) => {
  const user = c.get('user')!;
  const body = await c.req
    .json<{ portal?: string; items?: Record<string, unknown> }>()
    .catch(() => ({} as { portal?: string; items?: Record<string, unknown> }));

  const portal = body.portal || 'home';
  if (!['home', 'hotel', 'custom'].includes(portal)) {
    return c.json({ error: 'Invalid portal' }, 400);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO carts (user_id, portal, items_json, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, portal) DO UPDATE SET
       items_json = excluded.items_json,
       updated_at = excluded.updated_at`
  )
    .bind(user.id, portal, JSON.stringify(body.items || {}), nowIso)
    .run();

  return c.json({ ok: true, portal, updated_at: nowIso });
});
