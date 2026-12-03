import { Hono } from 'hono';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { catalogRoutes, zoneRoutes } from './routes/catalog';
import { orderRoutes, quotationRoutes } from './routes/orders';
import { paymentRoutes } from './routes/payments';
import { riderRoutes } from './routes/rider';
import { trackRoutes } from './routes/track';
import type { AppVariables, Env } from './types';

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.onError((err, c) => {
  console.error('Unhandled Worker Error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

app.get('/api/health', (c) => {
  return c.json({ ok: true, service: 'nityabloom-worker', timestamp: new Date().toISOString() });
});

app.route('/api/auth', authRoutes);
app.route('/api/zones', zoneRoutes);
app.route('/api/catalog', catalogRoutes);
app.route('/api/orders', orderRoutes);
app.route('/api/quotations', quotationRoutes);
app.route('/api/payments', paymentRoutes);
app.route('/api/track', trackRoutes);
app.route('/api/rider', riderRoutes);
app.route('/api/admin', adminRoutes);

app.get('/track/:token', (c) => {
  const token = c.req.param('token');
  return c.redirect(`/stitch_ntiyabloom_2.0/nityabloom_home_order_tracking_nb_10482/code.html?token=${encodeURIComponent(token)}`);
});

app.get('/rider', (c) => {
  return c.redirect('/stitch_ntiyabloom_2.0/nityabloom_rider_app/code.html');
});

app.all('/api/*', (c) => {
  return c.json({ error: 'API route not found' }, 404);
});

app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    const nowIso = new Date().toISOString();
    await Promise.all([
      env.DB.prepare(`DELETE FROM otp_challenges WHERE expires_at <= ?`).bind(nowIso).run(),
      env.DB.prepare(`DELETE FROM sessions WHERE expires_at <= ? OR revoked_at IS NOT NULL`).bind(nowIso).run(),
      env.DB.prepare(
        `UPDATE delivery_tracking
         SET gps_locked = 1, current_lat = NULL, current_lng = NULL
         WHERE (delivered_at IS NOT NULL OR expires_at <= ?) AND (gps_locked = 0 OR current_lat IS NOT NULL OR current_lng IS NOT NULL)`
      )
        .bind(nowIso)
        .run()
    ]);
  }
};
