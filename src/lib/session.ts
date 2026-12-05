import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppVariables, AuthUser, Env } from '../types';
import { generateRandomToken, sha256Hex } from './crypto';

export const SESSION_COOKIE_NAME = 'nb_session';
export const SESSION_TTL_SECONDS = 60 * 24 * 60 * 60; // 60 days

interface KvSessionPayload {
  userId: string;
  expiresAt: string;
}

export async function createSession(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  userId: string
): Promise<{ token: string; expiresAt: string }> {
  const rawToken = generateRandomToken(32);
  const tokenHash = await sha256Hex(`${rawToken}:${c.env.SESSION_SECRET || 'nb-default'}`);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();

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

  return { token: rawToken, expiresAt };
}

function extractToken(c: Context<{ Bindings: Env; Variables: AppVariables }>): string | null {
  const authHeader = c.req.header('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  return getCookie(c, SESSION_COOKIE_NAME) || null;
}

export async function revokeSession(
  c: Context<{ Bindings: Env; Variables: AppVariables }>
): Promise<void> {
  const rawToken = extractToken(c);
  if (rawToken) {
    const tokenHash = await sha256Hex(`${rawToken}:${c.env.SESSION_SECRET || 'nb-default'}`);
    await c.env.SESSIONS.delete(`sess:${tokenHash}`);
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
}

export async function resolveSessionUser(
  c: Context<{ Bindings: Env; Variables: AppVariables }>
): Promise<AuthUser | null> {
  const rawToken = extractToken(c);
  if (!rawToken) return null;

  const tokenHash = await sha256Hex(`${rawToken}:${c.env.SESSION_SECRET || 'nb-default'}`);
  const kvRaw = await c.env.SESSIONS.get(`sess:${tokenHash}`);
  if (!kvRaw) return null;

  let userId: string | null = null;
  try {
    const parsed = JSON.parse(kvRaw) as KvSessionPayload;
    if (parsed.expiresAt > new Date().toISOString()) {
      userId = parsed.userId;
    }
  } catch {
    return null;
  }

  if (!userId) return null;

  const user = await c.env.DB.prepare(
    `SELECT id, name, phone, role, active_portal, zone_id, created_at FROM users WHERE id = ?`
  )
    .bind(userId)
    .first<AuthUser>();

  return user || null;
}

export const requireAuth: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (c, next) => {
  const user = await resolveSessionUser(c);
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  c.set('user', user);
  await next();
};

export const requireAdmin: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (c, next) => {
  const user = await resolveSessionUser(c);
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (user.role !== 'admin') {
    return c.json({ error: 'Admin access required' }, 403);
  }
  c.set('user', user);
  await next();
};

export const requireRider: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (c, next) => {
  const user = await resolveSessionUser(c);
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (user.role !== 'rider' && user.role !== 'admin') {
    return c.json({ error: 'Rider access required' }, 403);
  }
  c.set('user', user);
  await next();
};
