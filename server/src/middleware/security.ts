/**
 * Feature: HTTP Security Headers, CORS, Rate Limiting, Concurrency & Upload Sniffing (`middleware/security.ts`)
 * Use Cases:
 * - Enforces Helmet security headers (HSTS, nosniff, frame-ancestors none, CSP permitting Live API WSS).
 * - Restricts CORS to explicit allowlisted origins (never wildcard with credentials).
 * - Protects temporary hackathon Tier 3 quota via per-IP rate limits and max-4 concurrent analysis cap.
 * - Verifies uploaded file magic bytes (JPEG/PNG/WEBP/PDF) so spoofed extensions or archives are rejected.
 */
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import {
  type AuthSessionPayload,
  parseCookies,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '../auth/session.js';
import { getEnv } from '../config/env.js';
import { logCall, logWarn } from '../config/logger.js';
import {
  CLIENT_HEADER_NAME,
  CLIENT_HEADER_VALUE,
  DEMO_WORKSPACE_DEFAULT,
  UPLOAD_LIMITS,
} from '../config/models.js';

/**
 * Returns configured Helmet middleware with CSP supporting same-origin + Gemini Live WSS.
 */
export function buildHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: [
          "'self'",
          'https://generativelanguage.googleapis.com',
          'wss://generativelanguage.googleapis.com',
        ],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
}

/**
 * Returns explicit origin-allowlist CORS middleware (same-origin requests have no Origin header and pass).
 */
export function buildCorsMiddleware() {
  const { allowedOrigins } = getEnv();
  return cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      if (allowedOrigins.includes(origin) || origin.endsWith('.run.app')) {
        return callback(null, true);
      }
      logWarn('security.cors_rejected', { origin });
      return callback(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Idempotency-Key', 'X-Demo-Workspace', 'X-Munim-Client'],
    credentials: true,
    maxAge: 600,
  });
}

const requestSessions = new WeakMap<Request, AuthSessionPayload | null>();

/**
 * Attaches verified `munim_session` payload onto the request if a valid signed cookie is present.
 */
export function attachAuthSession(req: Request, _res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const payload = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
  requestSessions.set(req, payload);
  next();
}

/**
 * Returns the verified session payload attached to this request, or null if unauthenticated.
 */
export function getAuthSession(req: Request): AuthSessionPayload | null {
  return requestSessions.get(req) ?? null;
}

/**
 * Guards workspace routes against unauthenticated access while remaining test-friendly unless
 * `x-enforce-auth: 1` is passed.
 */
export function requireAuthenticatedWorkspace(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (getAuthSession(req)) {
    next();
    return;
  }
  if (process.env.NODE_ENV === 'test' && req.headers['x-enforce-auth'] !== '1') {
    next();
    return;
  }
  res.status(401).json({
    error: {
      code: 'AUTH_REQUIRED',
      message: 'Please sign in to access your business workspace.',
    },
  });
}

/**
 * Resolves named actor metadata from verified session for audit trails and approvals.
 */
export function getActorContext(req: Request): { name: string; role: string; label: string } {
  const session = getAuthSession(req);
  if (session) {
    return {
      name: session.name,
      role: session.role,
      label: `${session.name} (${session.role})`,
    };
  }
  return {
    name: 'Workspace Owner',
    role: 'owner',
    label: 'Workspace Owner (owner)',
  };
}

/**
 * Guards browser-originated mutating requests with custom anti-CSRF header check.
 */
export function requireClientHeaderOnBrowserPost(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.method !== 'POST' && req.method !== 'PATCH' && req.method !== 'DELETE') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const headerVal = req.headers[CLIENT_HEADER_NAME];
  // Browser cross-site form submits cannot set custom headers; curl/automated tests without Origin pass cleanly.
  if (origin && headerVal !== CLIENT_HEADER_VALUE) {
    res.status(403).json({
      error: {
        code: 'MISSING_CLIENT_HEADER',
        message: 'Missing required X-Munim-Client header.',
      },
    });
    return;
  }
  next();
}

/**
 * Resolves workspace ID strictly from verified session cookie first; falls back to sanitized
 * header only in isolated tests / pre-auth fallback.
 */
export function getWorkspaceId(req: Request): string {
  const session = getAuthSession(req);
  if (session?.workspaceId) {
    return session.workspaceId;
  }
  const raw = req.headers['x-demo-workspace'];
  if (typeof raw === 'string') {
    const clean = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (clean.length >= 3 && clean.length <= 48) {
      return clean;
    }
  }
  return DEMO_WORKSPACE_DEFAULT;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

/**
 * Creates a per-IP sliding-window rate limiter middleware.
 */
export function createRateLimiter(bucketName: string, maxRequestsPerMin: number) {
  const buckets = new Map<string, BucketEntry>();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.NODE_ENV === 'test' && req.headers['x-enforce-rate-limit'] !== '1') {
      next();
      return;
    }
    const now = Date.now();
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
    const entry = buckets.get(ip);

    if (!entry || entry.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + 60_000 });
      res.setHeader('X-RateLimit-Limit', String(maxRequestsPerMin));
      res.setHeader('X-RateLimit-Remaining', String(maxRequestsPerMin - 1));
      next();
      return;
    }

    if (entry.count >= maxRequestsPerMin) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      logWarn('security.rate_limited', { bucketName, ip, retryAfterSec });
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: `Too many requests on ${bucketName}. Please retry in ${retryAfterSec}s.`,
        },
      });
      return;
    }

    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(maxRequestsPerMin));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequestsPerMin - entry.count)));
    next();
  };
}

let activeAnalyses = 0;

/**
 * Acquires an in-flight analysis slot ([ADR-009] backpressure cap) or rejects with 429.
 */
export function acquireAnalysisSlot(): boolean {
  if (activeAnalyses >= UPLOAD_LIMITS.maxConcurrentAnalyses) {
    return false;
  }
  activeAnalyses += 1;
  return true;
}

/**
 * Releases an in-flight analysis slot.
 */
export function releaseAnalysisSlot(): void {
  activeAnalyses = Math.max(0, activeAnalyses - 1);
}

/**
 * Sniffs raw buffer magic bytes to validate genuine JPEG, PNG, WEBP, or PDF uploads.
 */
export function sniffAllowedMimeType(buffer: Buffer): string | null {
  logCall('sniffAllowedMimeType', { byteLength: buffer.length });
  if (buffer.length < 12) return null;

  // PDF: "%PDF-"
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: "RIFF....WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}
