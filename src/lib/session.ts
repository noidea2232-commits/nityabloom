import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppVariables, AuthUser, Env } from '../types';
import { generateRandomToken, sha256Hex } from './crypto';

export const SESSION_COOKIE_NAME = 'nb_session';
export const SESSION_TTL_SECONDS = 60 * 24 * 60 * 60; // 60 days

interface KvSessionPayload {
  userId: number;
  expiresAt: string;
}

export async function createSession(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  userId: number
): Promise<{ tokenHash: string; expiresAt: string }> {
  const rawToken = generateRandomToken(32);
  const tokenHash = await sha256Hex(`${rawToken}:${c.env.SESSION_SECRET || 'nb-default'}`);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  const userAgent = c.req.header('user-agent') || null;
  const ipAddress = c.req.header('cf-connecting-ip') || null;

  await c.env.DB.prepare(
    `INSERT INTO sessions (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(userId, tokenHash, expiresAt, userAgent, ipAddress)
    .run();

  const kvPayload: KvSessionPayload = { userId, expiresAt };
  await c.env.SESSIONS.put(`sess:${tokenHash}`, JSON.stringify(kvPayload), {
    expirationTtl: SESSION_TTL_SECONDS
  });

  const isHttps = c.req.url.startsWith('https://');
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS
  });

  return { tokenHash, expiresAt };
}

export async function revokeSession(
  c: Context<{ Bindings: Env; Variables: AppVariables }>
): Promise<void> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (rawToken) {
    const tokenHash = await sha256Hex(`${rawToken}:${c.env.SESSION_SECRET || 'nb-default'}`);
    await Promise.all([
      c.env.SESSIONS.delete(`sess:${tokenHash}`),
      c.env.DB.prepare(`UPDATE sessions SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE token_hash = ?`)
        .bind(tokenHash)
        .run()
    ]);
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
}

export async function resolveSessionUser(
  c: Context<{ Bindings: Env; Variables: AppVariables }>
): Promise<{ user: AuthUser; tokenHash: string } | null> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(`${rawToken}:${c.env.SESSION_SECRET || 'nb-default'}`);
  const nowIso = new Date().toISOString();

  let userId: number | null = null;
  const kvRaw = await c.env.SESSIONS.get(`sess:${tokenHash}`);
  if (kvRaw) {
    try {
      const parsed = JSON.parse(kvRaw) as KvSessionPayload;
      if (parsed.expiresAt > nowIso) {
        userId = parsed.userId;
      }
    } catch {
      userId = null;
    }
  }

  if (!userId) {
    const row = await c.env.DB.prepare(
      `SELECT user_id, expires_at FROM sessions
       WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?`
    )
      .bind(tokenHash, nowIso)
      .first<{ user_id: number; expires_at: string }>();

    if (!row) return null;
    userId = row.user_id;
  }

  const user = await c.env.DB.prepare(
    `SELECT id, phone_e164, full_name, role, category_mode, default_zone_id, saved_address_json, is_active
     FROM users WHERE id = ? AND is_active = 1`
  )
    .bind(userId)
    .first<AuthUser>();

  if (!user) return null;
  return { user, tokenHash };
}

export const requireAuth: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (c, next) => {
  const resolved = await resolveSessionUser(c);
  if (!resolved) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  c.set('user', resolved.user);
  c.set('sessionTokenHash', resolved.tokenHash);
  await next();
};

export const requireAdmin: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (c, next) => {
  const resolved = await resolveSessionUser(c);
  if (!resolved) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (resolved.user.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }
  c.set('user', resolved.user);
  c.set('sessionTokenHash', resolved.tokenHash);
  await next();
};

export const requireRider: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (c, next) => {
  const resolved = await resolveSessionUser(c);
  if (!resolved) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (resolved.user.role !== 'rider' && resolved.user.role !== 'admin') {
    return c.json({ error: 'Rider access required' }, 403);
  }
  c.set('user', resolved.user);
  c.set('sessionTokenHash', resolved.tokenHash);
  await next();
};
