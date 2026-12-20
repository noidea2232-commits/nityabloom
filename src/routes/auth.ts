import { Hono, type Context } from 'hono';
import { constantTimeEqual, generateFourDigitOtp, generateRandomToken, getSessionSecret, sha256Hex } from '../lib/crypto';
import { normalizeIndianPhone, parseAdminPhones } from '../lib/phone';
import { createSession, requireAuth, resolveSessionUser, revokeSession } from '../lib/session';
import { sendLoginOtpWhatsApp } from '../lib/whatsapp';
import type { AppVariables, AuthUser, Env } from '../types';

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const userRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

interface OtpKvRecord {
  hash: string;
  attempts: number;
}

function isWithinBengaluruGeofence(lat: number, lng: number): boolean {
  return lat >= 12.70 && lat <= 13.25 && lng >= 77.35 && lng <= 78.10;
}

function isWhatsAppConfigured(env: Env): boolean {
  return Boolean(
    env.WHATSAPP_API_TOKEN &&
      env.WHATSAPP_API_TOKEN !== 'mock' &&
      env.WHATSAPP_PHONE_NUMBER_ID &&
      env.WHATSAPP_API_URL
  );
}

async function upsertAndIssueSession(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  phone: string,
  rawName?: string
) {
  const adminSet = parseAdminPhones(c.env.ADMIN_PHONES);
  const riderRow = await c.env.DB.prepare(`SELECT id FROM riders WHERE phone = ?`).bind(phone).first<{ id: string }>();
  const resolvedRole = adminSet.has(phone) ? 'admin' : riderRow ? 'rider' : 'customer';

  let user = await c.env.DB.prepare(
    `SELECT id, name, phone, role, active_portal, zone_id, created_at FROM users WHERE phone = ?`
  )
    .bind(phone)
    .first<AuthUser>();

  const cleanName = (rawName || '').trim().slice(0, 100);

  if (!user) {
    const newId = `u-${generateRandomToken(8)}`;
    const nowIso = new Date().toISOString();
    const displayName = cleanName.length >= 2 ? cleanName : 'NityaBloom Guest';
    await c.env.DB.prepare(
      `INSERT INTO users (id, name, phone, role, active_portal, zone_id, created_at)
       VALUES (?, ?, ?, ?, NULL, 1, ?)`
    )
      .bind(newId, displayName, phone, resolvedRole, nowIso)
      .run();

    user = {
      id: newId,
      name: displayName,
      phone,
      role: resolvedRole,
      active_portal: null,
      zone_id: 1,
      created_at: nowIso
    };
  } else {
    const nextName = cleanName.length >= 2 ? cleanName : user.name;
    const nextRole = resolvedRole === 'admin' ? 'admin' : resolvedRole === 'rider' ? 'rider' : user.role;
    if (nextName !== user.name || nextRole !== user.role) {
      await c.env.DB.prepare(`UPDATE users SET name = ?, role = ? WHERE id = ?`)
        .bind(nextName, nextRole, user.id)
        .run();
      user.name = nextName;
      user.role = nextRole;
    }
  }

  const { token, expiresAt } = await createSession(c, user.id);
  return { token, expiresAt, user };
}

authRoutes.post('/otp/send', async (c) => {
  const body = await c.req
    .json<{ phone?: string; name?: string; turnstileToken?: string }>()
    .catch(() => ({} as { phone?: string; name?: string; turnstileToken?: string }));

  const phone = normalizeIndianPhone(body.phone);
  if (!phone) {
    return c.json({ error: 'Invalid Indian mobile number. Expected 10-digit or +91XXXXXXXXXX.' }, 400);
  }

  // Optional Cloudflare Turnstile verification in production
  if (c.env.TURNSTILE_SECRET_KEY && c.env.ENVIRONMENT !== 'development') {
    const token = body.turnstileToken || '';
    if (!token) {
      return c.json({ error: 'Turnstile verification required' }, 400);
    }
    const form = new URLSearchParams();
    form.set('secret', c.env.TURNSTILE_SECRET_KEY);
    form.set('response', token);
    const tsRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      body: form
    });
    const tsJson = (await tsRes.json()) as { success?: boolean };
    if (!tsJson.success) {
      return c.json({ error: 'Turnstile verification failed' }, 403);
    }
  }

  const isDev = c.env.ENVIRONMENT === 'development';
  // KV Rate Limit: 30s cooldown + max 3 OTPs per 15 min (enforced in production)
  const cooldownKey = `otp_cd:${phone}`;
  const rateKey = `otp_rl:${phone}`;
  const [inCooldown, rlRaw] = await Promise.all([
    c.env.SESSIONS.get(cooldownKey),
    c.env.SESSIONS.get(rateKey)
  ]);

  if (!isDev && inCooldown && Number(inCooldown) > Date.now()) {
    return c.json({ error: 'Please wait 30 seconds before requesting another OTP' }, 429);
  }
  const rlCount = rlRaw ? Number(rlRaw) || 0 : 0;
  if (!isDev && rlCount >= 3) {
    return c.json({ error: 'Too many OTP requests. Please try again in 15 minutes.' }, 429);
  }

  const otp = generateFourDigitOtp();
  const hash = await sha256Hex(`${otp}${phone}${getSessionSecret(c.env)}`);

  await Promise.all([
    c.env.SESSIONS.put(`otp:${phone}`, JSON.stringify({ hash, attempts: 0 } satisfies OtpKvRecord), {
      expirationTtl: 300
    }),
    c.env.SESSIONS.put(cooldownKey, String(Date.now() + 30000), { expirationTtl: 60 }),
    c.env.SESSIONS.put(rateKey, String(rlCount + 1), { expirationTtl: 900 })
  ]);

  await sendLoginOtpWhatsApp(c.env, phone, otp);

  return c.json({
    ok: true,
    phone,
    expires_in_seconds: 300,
    whatsappConfigured: isWhatsAppConfigured(c.env),
    ...(isDev ? { dev_otp: otp } : {})
  });
});

// Direct / demo entry when WhatsApp Cloud API is not yet configured
authRoutes.post('/demo-entry', async (c) => {
  if (isWhatsAppConfigured(c.env)) {
    return c.json({ error: 'Direct entry is disabled when WhatsApp OTP is configured' }, 403);
  }
  const body = await c.req
    .json<{ phone?: string; name?: string }>()
    .catch(() => ({} as { phone?: string; name?: string }));
  const phone = normalizeIndianPhone(body.phone);
  if (!phone) {
    return c.json({ error: 'Invalid Indian mobile number. Expected 10-digit or +91XXXXXXXXXX.' }, 400);
  }
  const { token, expiresAt, user } = await upsertAndIssueSession(c, phone, body.name);
  return c.json({
    ok: true,
    directEntry: true,
    token,
    expires_at: expiresAt,
    user,
    active_portal: user.active_portal
  });
});

authRoutes.post('/otp/verify', async (c) => {
  const body = await c.req
    .json<{ phone?: string; otp?: string; name?: string }>()
    .catch(() => ({} as { phone?: string; otp?: string; name?: string }));

  const phone = normalizeIndianPhone(body.phone);
  const otp = (body.otp || '').trim();
  if (!phone || !/^\d{4}$/.test(otp)) {
    return c.json({ error: 'Valid phone and 4-digit OTP are required' }, 400);
  }

  const kvKey = `otp:${phone}`;
  const raw = await c.env.SESSIONS.get(kvKey);
  if (!raw) {
    return c.json({ error: 'OTP expired or not found. Please request a new code.' }, 400);
  }

  let record: OtpKvRecord;
  try {
    record = JSON.parse(raw) as OtpKvRecord;
  } catch {
    return c.json({ error: 'Invalid OTP challenge state' }, 400);
  }

  if (record.attempts >= 5) {
    await c.env.SESSIONS.delete(kvKey);
    return c.json({ error: 'Too many failed OTP attempts. Please request a new code.' }, 429);
  }

  const submittedHash = await sha256Hex(`${otp}${phone}${getSessionSecret(c.env)}`);
  if (!constantTimeEqual(submittedHash, record.hash)) {
    await c.env.SESSIONS.put(
      kvKey,
      JSON.stringify({ hash: record.hash, attempts: record.attempts + 1 } satisfies OtpKvRecord),
      { expirationTtl: 300 }
    );
    return c.json({ error: 'Incorrect OTP code' }, 400);
  }

  await c.env.SESSIONS.delete(kvKey);
  const { token, expiresAt, user } = await upsertAndIssueSession(c, phone, body.name);

  return c.json({
    ok: true,
    token,
    expires_at: expiresAt,
    user,
    active_portal: user.active_portal
  });
});

authRoutes.get('/me', requireAuth, async (c) => {
  const user = c.get('user')!;
  const { results: addresses } = await c.env.DB.prepare(
    `SELECT * FROM addresses WHERE user_id = ?`
  )
    .bind(user.id)
    .all();

  return c.json({
    user,
    addresses
  });
});

authRoutes.post('/logout', async (c) => {
  const user = await resolveSessionUser(c);
  if (user) {
    await c.env.DB.prepare(`UPDATE users SET active_portal = NULL WHERE id = ?`).bind(user.id).run();
  }
  await revokeSession(c);
  return c.json({ ok: true });
});

// ============================================================================
// USER PORTAL, ZONE GEOFENCE & ADDRESSES
// ============================================================================

userRoutes.use('*', requireAuth);

userRoutes.post('/portal', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json<{ portal?: string | null }>().catch(() => ({} as { portal?: string | null }));
  const portal = body.portal || null;
  if (portal && !['home', 'hotel', 'custom', 'admin'].includes(portal)) {
    return c.json({ error: 'Invalid portal' }, 400);
  }
  await c.env.DB.prepare(`UPDATE users SET active_portal = ? WHERE id = ?`).bind(portal, user.id).run();
  return c.json({ ok: true, active_portal: portal });
});

userRoutes.post('/zone', async (c) => {
  const user = c.get('user')!;
  const body = await c.req
    .json<{
      lat?: number | null;
      lng?: number | null;
      accuracy?: number | null;
      line1?: string;
      line2?: string;
      zoneId?: number;
      pincode?: string;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const lat = typeof body.lat === 'number' && Number.isFinite(body.lat) && body.lat >= -90 && body.lat <= 90 ? body.lat : null;
  const lng = typeof body.lng === 'number' && Number.isFinite(body.lng) && body.lng >= -180 && body.lng <= 180 ? body.lng : null;

  if (lat !== null && lng !== null && !isWithinBengaluruGeofence(lat, lng)) {
    return c.json({
      ok: false,
      serviceable: false,
      message: 'Outside delivery zone'
    }, 400);
  }

  const zoneId = Number(body.zoneId) || 1;
  const line1 = typeof body.line1 === 'string' ? body.line1.trim() : '';
  const line2 = typeof body.line2 === 'string' ? body.line2.trim() : '';
  const fullAddr = [line1, line2].filter(Boolean).join(', ') || 'Bengaluru';
  const pinMatch = fullAddr.match(/\b(\d{6})\b/);
  const pincode = typeof body.pincode === 'string' ? body.pincode : pinMatch ? pinMatch[1] : null;

  await c.env.DB.prepare(`UPDATE users SET zone_id = ? WHERE id = ?`).bind(zoneId, user.id).run();

  const addrId = `addr-${user.id}-primary`;
  await c.env.DB.prepare(
    `INSERT INTO addresses (id, user_id, portal, label, contact_name, address_line, pincode, zone_id, lat, lng, gps_accuracy_m)
     VALUES (?, ?, 'home', 'Primary', ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       address_line = excluded.address_line,
       pincode = excluded.pincode,
       zone_id = excluded.zone_id,
       lat = excluded.lat,
       lng = excluded.lng,
       gps_accuracy_m = excluded.gps_accuracy_m`
  )
    .bind(
      addrId,
      user.id,
      user.name,
      fullAddr,
      pincode,
      zoneId,
      lat,
      lng,
      typeof body.accuracy === 'number' ? Math.round(body.accuracy) : null
    )
    .run();

  return c.json({
    ok: true,
    serviceable: true,
    zoneId,
    address: fullAddr,
    pincode
  });
});

userRoutes.get('/addresses', async (c) => {
  const user = c.get('user')!;
  const portal = c.req.query('portal');
  const sql = portal
    ? `SELECT * FROM addresses WHERE user_id = ? AND portal = ?`
    : `SELECT * FROM addresses WHERE user_id = ?`;
  const { results } = portal
    ? await c.env.DB.prepare(sql).bind(user.id, portal).all()
    : await c.env.DB.prepare(sql).bind(user.id).all();
  return c.json({ addresses: results });
});

userRoutes.post('/addresses', async (c) => {
  const user = c.get('user')!;
  const body = await c.req
    .json<{
      portal?: string;
      label?: string;
      contact_name?: string;
      name?: string;
      address_line?: string;
      address?: string;
      pincode?: string;
      zone_id?: number;
      lat?: number;
      lng?: number;
    }>()
    .catch(() => ({} as Record<string, unknown>));

  const addressLine = String(body.address_line || body.address || '').trim();
  if (!addressLine) {
    return c.json({ error: 'address_line is required' }, 400);
  }

  const id = `addr-${generateRandomToken(6)}`;
  const portal = String(body.portal || 'home');
  const label = String(body.label || 'Saved');
  const contactName = String(body.contact_name || body.name || user.name);
  const pinMatch = addressLine.match(/\b(\d{6})\b/);
  const pincode = typeof body.pincode === 'string' ? body.pincode : pinMatch ? pinMatch[1] : null;

  await c.env.DB.prepare(
    `INSERT INTO addresses (id, user_id, portal, label, contact_name, address_line, pincode, zone_id, lat, lng)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      user.id,
      portal,
      label,
      contactName,
      addressLine,
      pincode,
      body.zone_id ? Number(body.zone_id) : user.zone_id,
      typeof body.lat === 'number' ? body.lat : null,
      typeof body.lng === 'number' ? body.lng : null
    )
    .run();

  return c.json({
    ok: true,
    address: {
      id,
      portal,
      label,
      name: contactName,
      contact_name: contactName,
      address: addressLine,
      address_line: addressLine,
      pincode
    }
  }, 201);
});
