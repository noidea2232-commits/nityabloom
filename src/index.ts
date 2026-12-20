import { Hono } from 'hono';
import { OrderTrackingRoom } from './durable/OrderTrackingRoom';
import { adminRoutes } from './routes/admin';
import { authRoutes, userRoutes } from './routes/auth';
import { cartRoutes, catalogRoutes, slotRoutes, zoneRoutes } from './routes/catalog';
import { checkoutRoutes, orderRoutes, quoteRoutes, webhookRoutes } from './routes/orders';
import { riderRoutes } from './routes/rider';
import type { AppVariables, Env } from './types';

export { OrderTrackingRoom };

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const DEFAULT_ALLOWED_ORIGINS = [
  'https://nityabloom.in',
  'https://www.nityabloom.in',
  'https://nityabloom-production.nityabloom-worker.workers.dev',
  'http://localhost:8787',
  'http://127.0.0.1:8787',
  'http://127.0.0.1:8799'
];

// Security headers applied to all responses (OWASP A05)
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'geolocation=(self)');
  if (c.req.url.startsWith('https://')) {
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
});

// Strict origin-allowlisted CORS for /api/* (never wildcard '*' with credentials)
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('origin');
  const extra = (c.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);

  if (origin && allowed.has(origin)) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Vary', 'Origin');
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }

  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204);
  }
  await next();
});

app.onError((_err, c) => {
  console.error('Unhandled Worker Error');
  return c.json({ error: 'Internal server error', code: 'INTERNAL_ERROR' }, 500);
});

app.get('/api/health', (c) => {
  return c.json({ ok: true, service: 'nityabloom-worker', timestamp: new Date().toISOString() });
});

app.get('/api/v1/health', (c) => {
  return c.json({ ok: true, service: 'nityabloom-worker', version: 'v1', timestamp: new Date().toISOString() });
});

app.get('/api/v1/config', (c) => {
  return c.json({
    googleMapsApiKey: c.env.GOOGLE_MAPS_API_KEY || null
  });
});

app.route('/api/v1/auth', authRoutes);
app.route('/api/v1/user', userRoutes);
app.route('/api/v1/zones', zoneRoutes);
app.route('/api/v1/slots', slotRoutes);
app.route('/api/v1/catalog', catalogRoutes);
app.route('/api/v1/cart', cartRoutes);
app.route('/api/v1/orders', orderRoutes);
app.route('/api/v1/quotes', quoteRoutes);
app.route('/api/v1/checkout', checkoutRoutes);
app.route('/api/v1/webhooks', webhookRoutes);
app.route('/api/v1/rider', riderRoutes);
app.route('/api/v1/admin', adminRoutes);

app.all('/api/*', (c) => {
  return c.json({ error: 'API route not found' }, 404);
});

// Clean SPA/shell routes for /admin and /track/:orderId
app.get('/admin', async (c) => {
  return c.env.ASSETS.fetch(new Request(new URL('/index.html', c.req.url), c.req.raw));
});
app.get('/admin/*', async (c) => {
  return c.env.ASSETS.fetch(new Request(new URL('/index.html', c.req.url), c.req.raw));
});
app.get('/track/:orderId', async (c) => {
  return c.env.ASSETS.fetch(new Request(new URL('/index.html', c.req.url), c.req.raw));
});

app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    // Scrub rider coordinates from delivered orders older than 24h
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare(
      `UPDATE orders SET rider_lat = NULL, rider_lng = NULL WHERE status_badge = 'Delivered' AND created_at <= ?`
    )
      .bind(cutoff)
      .run();
  }
};
