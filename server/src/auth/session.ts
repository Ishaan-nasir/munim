/**
 * Feature: Signed HttpOnly Session Cookies & Scrypt Password Auth (`auth/session.ts`)
 * Use Cases:
 * - Hashes user passwords using `crypto.scryptSync` + 16-byte random salt verified via `timingSafeEqual`.
 * - Mints and verifies HMAC-SHA256 signed `munim_session` HttpOnly cookies binding every request
 *   to an authenticated user identity, role (`owner | accountant | ca | staff`), and `workspaceId`.
 * - Uses `AUTH_SESSION_SECRET` when configured, or derives an ephemeral process secret in dev/test.
 */
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Response } from 'express';
import { getEnv } from '../config/env.js';

export type MemberRole = 'owner' | 'accountant' | 'ca' | 'staff';

export interface AuthSessionPayload {
  userId: string;
  email: string;
  name: string;
  role: MemberRole;
  workspaceId: string;
  exp: number;
}

export const SESSION_COOKIE_NAME = 'munim_session';
const SESSION_TTL_SEC = 7 * 24 * 60 * 60; // 7 days

const ephemeralSecret = randomBytes(32);

function getSigningSecret(): Buffer {
  const explicit = process.env.AUTH_SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return createHash('sha256').update(explicit).digest();
  }
  const env = getEnv();
  if (env.nodeEnv === 'production' && env.geminiApiKey && env.googleCloudProject) {
    // Stable runtime derivation across Cloud Run container instances without hardcoding any secret
    return createHash('sha256')
      .update(`munim-session|${env.googleCloudProject}|${env.geminiApiKey}`)
      .digest();
  }
  return ephemeralSecret;
}

/**
 * Hashes a plaintext password with a random 16-byte salt using `scryptSync`.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored `scrypt` hash in constant time.
 */
export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const target = Buffer.from(hexHash, 'hex');
    if (derived.length !== target.length) return false;
    return timingSafeEqual(derived, target);
  } catch {
    return false;
  }
}

/**
 * Signs an authenticated session payload into `<base64url>.<hmac>`.
 */
export function signSessionToken(
  input: Omit<AuthSessionPayload, 'exp'>,
  ttlSeconds = SESSION_TTL_SEC,
): string {
  const payload: AuthSessionPayload = {
    ...input,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSigningSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

/**
 * Verifies signature & expiry of a signed session cookie token, returning null when invalid.
 */
export function verifySessionToken(token: string | undefined): AuthSessionPayload | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const body = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!body || !sig) return null;

  try {
    const expectedSig = createHmac('sha256', getSigningSecret()).update(body).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AuthSessionPayload;
    if (
      !decoded ||
      typeof decoded.userId !== 'string' ||
      typeof decoded.workspaceId !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }
    if (decoded.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

/**
 * Parses HTTP Cookie header into key -> decoded value map.
 */
export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const rawVal = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

/**
 * Attaches the signed HttpOnly session cookie onto the HTTP response.
 */
export function setSessionCookie(res: Response, token: string): void {
  const isProd = getEnv().nodeEnv === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SEC * 1000,
    secure: isProd,
  });
}

/**
 * Clears the HttpOnly session cookie cleanly on sign-out.
 */
export function clearSessionCookie(res: Response): void {
  const isProd = getEnv().nodeEnv === 'production';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isProd,
  });
}
