import { Hono } from 'hono';
import { generateFourDigitOtp, sha256Hex, constantTimeEqual } from '../lib/crypto';
import { normalizeIndianPhone, parseAdminPhones } from '../lib/phone';
import { createSession, requireAuth, revokeSession } from '../lib/session';
import { sendLoginOtpWhatsApp } from '../lib/whatsapp';
import type { AppVariables, CategoryMode, Env } from '../types';

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

authRoutes.post('/send-otp', async (c) => {
  const body = await c.req.json<{ phone?: string; full_name?: string }>().catch(() => ({} as { phone?: string; full_name?: string }));
  const phone = normalizeIndianPhone(body.phone);
  if (!phone) {
    return c.json({ error: 'Invalid Indian mobile number. Expected 10-digit or +91XXXXXXXXXX.' }, 400);
  }

  const otp = generateFourDigitOtp();
  const otpHash = await sha256Hex(`${phone}:${otp}:${c.env.SESSION_SECRET || 'nb-default'}`);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  await c.env.DB.prepare(
    `INSERT INTO otp_challenges (phone_e164, otp_hash, purpose, expires_at)
     VALUES (?, ?, 'login', ?)`
  )
    .bind(phone, otpHash, expiresAt)
    .run();

  const isDev = c.env.ENVIRONMENT === 'development' || !c.env.WHATSAPP_API_TOKEN;
  await sendLoginOtpWhatsApp(c.env, c.env.DB, phone, otp);

  return c.json({
    ok: true,
    phone_e164: phone,
    expires_in_seconds: 300,
    ...(isDev ? { dev_otp: otp } : {})
  });
});

authRoutes.post('/verify-otp', async (c) => {
  const body = await c.req.json<{
    phone?: string;
    otp?: string;
    full_name?: string;
    category_mode?: CategoryMode;
  }>().catch(() => ({} as { phone?: string; otp?: string; full_name?: string; category_mode?: CategoryMode }));

  const phone = normalizeIndianPhone(body.phone);
  const otp = (body.otp || '').trim();
  if (!phone || !/^\d{4}$/.test(otp)) {
    return c.json({ error: 'Valid phone and 4-digit OTP are required' }, 400);
  }

  const nowIso = new Date().toISOString();
  const challenge = await c.env.DB.prepare(
    `SELECT id, otp_hash, attempts, expires_at
     FROM otp_challenges
     WHERE phone_e164 = ? AND verified_at IS NULL AND expires_at > ?
     ORDER BY id DESC LIMIT 1`
  )
    .bind(phone, nowIso)
    .first<{ id: number; otp_hash: string; attempts: number; expires_at: string }>();

  if (!challenge) {
    return c.json({ error: 'OTP expired or not found. Please request a new code.' }, 400);
  }

  if (challenge.attempts >= 5) {
    return c.json({ error: 'Too many failed OTP attempts. Please request a new code.' }, 429);
  }

  const submittedHash = await sha256Hex(`${phone}:${otp}:${c.env.SESSION_SECRET || 'nb-default'}`);
  if (!constantTimeEqual(submittedHash, challenge.otp_hash)) {
    await c.env.DB.prepare(`UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?`)
      .bind(challenge.id)
      .run();
    return c.json({ error: 'Incorrect OTP code' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE otp_challenges SET verified_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
  )
    .bind(challenge.id)
    .run();

  const adminSet = parseAdminPhones(c.env.ADMIN_PHONES);
  const riderRow = await c.env.DB.prepare(`SELECT id FROM riders WHERE phone_e164 = ?`)
    .bind(phone)
    .first<{ id: number }>();

  const targetRole = adminSet.has(phone) ? 'admin' : riderRow ? 'rider' : 'customer';

  let user = await c.env.DB.prepare(
    `SELECT id, phone_e164, full_name, role, category_mode, default_zone_id, saved_address_json, is_active
     FROM users WHERE phone_e164 = ?`
  )
    .bind(phone)
    .first<{
      id: number;
      phone_e164: string;
      full_name: string;
      role: 'customer' | 'rider' | 'admin';
      category_mode: CategoryMode;
      default_zone_id: number | null;
      saved_address_json: string | null;
      is_active: number;
    }>();

  const cleanName = (body.full_name || '').trim();

  if (!user) {
    const mode: CategoryMode = body.category_mode && ['home', 'hotel', 'custom'].includes(body.category_mode)
      ? body.category_mode
      : 'home';
    const insertRes = await c.env.DB.prepare(
      `INSERT INTO users (phone_e164, full_name, role, category_mode)
       VALUES (?, ?, ?, ?)`
    )
      .bind(phone, cleanName.length >= 2 ? cleanName : 'NityaBloom Guest', targetRole, mode)
      .run();

    user = await c.env.DB.prepare(
      `SELECT id, phone_e164, full_name, role, category_mode, default_zone_id, saved_address_json, is_active
       FROM users WHERE id = ?`
    )
      .bind(insertRes.meta.last_row_id)
      .first();
  } else {
    const nextName = cleanName.length >= 2 ? cleanName : user.full_name;
    const nextRole = targetRole === 'admin' ? 'admin' : targetRole === 'rider' ? 'rider' : user.role;
    if (nextName !== user.full_name || nextRole !== user.role) {
      await c.env.DB.prepare(
        `UPDATE users SET full_name = ?, role = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      )
        .bind(nextName, nextRole, user.id)
        .run();
      user.full_name = nextName;
      user.role = nextRole;
    }
  }

  if (!user) {
    return c.json({ error: 'Failed to provision user account' }, 500);
  }

  await createSession(c, user.id);

  let savedZone = null;
  if (user.default_zone_id) {
    savedZone = await c.env.DB.prepare(`SELECT * FROM zones WHERE id = ?`)
      .bind(user.default_zone_id)
      .first();
  }

  return c.json({
    ok: true,
    user: {
      id: user.id,
      phone_e164: user.phone_e164,
      full_name: user.full_name,
      role: user.role,
      category_mode: user.category_mode,
      default_zone_id: user.default_zone_id
    },
    saved_zone: savedZone,
    active_portal: user.category_mode
  });
});

authRoutes.get('/me', requireAuth, async (c) => {
  const user = c.get('user')!;
  let defaultZone = null;
  if (user.default_zone_id) {
    defaultZone = await c.env.DB.prepare(`SELECT * FROM zones WHERE id = ?`)
      .bind(user.default_zone_id)
      .first();
  }
  return c.json({
    user: {
      id: user.id,
      phone_e164: user.phone_e164,
      full_name: user.full_name,
      role: user.role,
      category_mode: user.category_mode,
      default_zone_id: user.default_zone_id,
      saved_addresses: user.saved_address_json ? JSON.parse(user.saved_address_json) : []
    },
    saved_zone: defaultZone,
    active_portal: user.category_mode
  });
});

authRoutes.post('/logout', async (c) => {
  await revokeSession(c);
  return c.json({ ok: true });
});
