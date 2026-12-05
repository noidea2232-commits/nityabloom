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

app.onError((err, c) => {
  console.error('Unhandled Worker Error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

app.get('/api/health', (c) => {
  return c.json({ ok: true, service: 'nityabloom-worker', timestamp: new Date().toISOString() });
});

app.get('/api/v1/health', (c) => {
  return c.json({ ok: true, service: 'nityabloom-worker', version: 'v1', timestamp: new Date().toISOString() });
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
