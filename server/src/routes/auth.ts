/**
 * Feature: Authentication & Workspace Session Routes (`routes/auth.ts`)
 * Use Cases:
 * - `GET /api/auth/me`: Returns current signed-in user, workspaceId, BusinessProfile, and team members.
 * - `POST /api/auth/register`: Creates a new password-hashed user + isolated workspace + profile.
 * - `POST /api/auth/login`: Authenticates user email/password and sets signed HttpOnly cookie.
 * - `POST /api/auth/demo`: 1-tap demo sign-in into `demo-smb-01` (Kamal Hardware Store).
 * - `POST /api/auth/logout`: Clears session cookie cleanly.
 */
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  clearSessionCookie,
  setSessionCookie,
  signSessionToken,
} from '../auth/session.js';
import { logCall, logError } from '../config/logger.js';
import { DEMO_WORKSPACE_DEFAULT, RATE_LIMITS } from '../config/models.js';
import { createRateLimiter, getAuthSession } from '../middleware/security.js';
import {
  authenticateUser,
  getBusinessProfile,
  getOrCreateDemoSessionUser,
  listWorkspaceMembers,
  registerUserAndWorkspace,
} from '../store/account-store.js';
import {
  listWorkspaceBankAlerts,
  seedDemoBankAlertsFast,
} from '../integrations/gmail-sync.js';
import { getStore } from '../store/index.js';

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  businessName: z.string().trim().min(2).max(100),
  gstin: z.string().trim().max(15).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

/**
 * Builds the Express router for `/api/auth/*`.
 */
export function buildAuthRouter(): Router {
  const router = Router();
  const authLimiter = createRateLimiter('auth', RATE_LIMITS.decisionPerMin);
  const readLimiter = createRateLimiter('auth.read', RATE_LIMITS.defaultReadPerMin);

  router.get('/me', readLimiter, async (req: Request, res: Response) => {
    const session = getAuthSession(req);
    if (!session) {
      res.json({ authenticated: false });
      return;
    }
    try {
      const [profile, members] = await Promise.all([
        getBusinessProfile(session.workspaceId),
        listWorkspaceMembers(session.workspaceId),
      ]);
      res.json({
        authenticated: true,
        user: {
          id: session.userId,
          email: session.email,
          name: session.name,
          role: session.role,
          workspaceId: session.workspaceId,
        },
        workspaceId: session.workspaceId,
        profile,
        members,
      });
    } catch (err) {
      logError('auth.me_failed', err);
      res.status(503).json({ error: { code: 'AUTH_STORE_UNAVAILABLE', message: 'Could not load session.' } });
    }
  });

  router.post('/register', authLimiter, async (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_REGISTRATION',
          message: parsed.error.issues[0]?.message || 'Provide name, valid email, password (8+ chars), and business name.',
        },
      });
      return;
    }

    logCall('POST /api/auth/register', { email: parsed.data.email });
    try {
      const created = await registerUserAndWorkspace(parsed.data);
      const token = signSessionToken({
        userId: created.user.id,
        email: created.user.email,
        name: created.user.name,
        role: created.user.role,
        workspaceId: created.user.workspaceId,
      });
      setSessionCookie(res, token);
      const members = await listWorkspaceMembers(created.user.workspaceId);
      res.status(201).json({
        authenticated: true,
        user: created.user,
        workspaceId: created.user.workspaceId,
        profile: created.profile,
        members,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create account.';
      const status = msg.includes('already exists') ? 409 : 400;
      res.status(status).json({ error: { code: 'REGISTER_FAILED', message: msg } });
    }
  });

  router.post('/login', authLimiter, async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_LOGIN', message: 'Provide valid email and password.' },
      });
      return;
    }

    logCall('POST /api/auth/login', { email: parsed.data.email });
    try {
      const user = await authenticateUser(parsed.data.email, parsed.data.password);
      if (!user) {
        res.status(401).json({
          error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' },
        });
        return;
      }

      const token = signSessionToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        workspaceId: user.workspaceId,
      });
      setSessionCookie(res, token);
      const [profile, members] = await Promise.all([
        getBusinessProfile(user.workspaceId),
        listWorkspaceMembers(user.workspaceId),
      ]);
      res.json({
        authenticated: true,
        user,
        workspaceId: user.workspaceId,
        profile,
        members,
      });
    } catch (err) {
      logError('auth.login_failed', err);
      res.status(503).json({ error: { code: 'LOGIN_FAILED', message: 'Sign-in service unavailable.' } });
    }
  });

  router.post('/demo', authLimiter, async (_req: Request, res: Response) => {
    logCall('POST /api/auth/demo', {});
    try {
      const demoUser = await getOrCreateDemoSessionUser();
      await getStore().seedDemoBaseline(DEMO_WORKSPACE_DEFAULT, false);
      const existingAlerts = await listWorkspaceBankAlerts(DEMO_WORKSPACE_DEFAULT);
      if (existingAlerts.length === 0) {
        await seedDemoBankAlertsFast(DEMO_WORKSPACE_DEFAULT);
      }
      const [profile, members] = await Promise.all([
        getBusinessProfile(demoUser.workspaceId),
        listWorkspaceMembers(demoUser.workspaceId),
      ]);
      const token = signSessionToken({
        userId: demoUser.id,
        email: demoUser.email,
        name: demoUser.name,
        role: demoUser.role,
        workspaceId: demoUser.workspaceId,
      });
      setSessionCookie(res, token);
      res.json({
        authenticated: true,
        user: demoUser,
        workspaceId: demoUser.workspaceId,
        profile,
        members,
      });
    } catch (err) {
      logError('auth.demo_failed', err);
      res.status(503).json({ error: { code: 'DEMO_LOGIN_FAILED', message: 'Could not start demo session.' } });
    }
  });

  router.post('/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  return router;
}
