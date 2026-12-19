/**
 * Feature: Gmail OAuth, Last-4 Bank/Card Alert & Inbox Sync Routes (`routes/gmail.ts`)
 * Use Cases:
 * - Public `GET /api/integrations/gmail/callback` (verifies HMAC-signed single-use `state` &
 *   stores AES-256-GCM encrypted refresh/access tokens in Cloud Firestore).
 * - Authenticated endpoints for Settings & Advisor:
 *   - `GET /api/integrations/gmail/status`
 *   - `POST /api/integrations/gmail/accounts` & `DELETE /api/integrations/gmail/accounts/:id`
 *   - `GET /api/integrations/gmail/authorize`
 *   - `POST /api/integrations/gmail/sync`
 *   - `POST /api/integrations/gmail/alerts/:id/confirm` (1-tap confirm receivable settlement w/ UTR)
 *   - `POST /api/integrations/gmail/alerts/:id/dismiss`
 *   - `POST /api/integrations/gmail/disconnect`
 */
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { buildWorkspaceFinancialSummary } from '../advisor/ledger-advisor.js';
import { logCall, logError } from '../config/logger.js';
import { RATE_LIMITS } from '../config/models.js';
import {
  addWorkspaceBankAccount,
  getGmailConnection,
  listWorkspaceBankAccounts,
  listWorkspaceBankAlerts,
  openTokenBlob,
  reconcileWorkspaceBankAlerts,
  removeWorkspaceBankAccount,
  saveGmailConnection,
  sealTokenBlob,
  updateBankAlertStatus,
} from '../integrations/gmail-store.js';
import {
  buildGoogleAuthorizeUrl,
  exchangeGoogleAuthCode,
  isGmailOAuthConfigured,
  mintGoogleOAuthState,
  revokeGoogleToken,
  type StoredGoogleTokenBundle,
  syncWorkspaceInbox,
  verifyGoogleOAuthState,
} from '../integrations/gmail-sync.js';
import {
  createRateLimiter,
  getActorContext,
  getAuthSession,
  getWorkspaceId,
  requireAuthenticatedWorkspace,
} from '../middleware/security.js';
import { recordWorkspaceActivity } from '../store/account-store.js';
import { getStore } from '../store/index.js';
import { listWorkspaceReceivables, markReceivablePaid } from '../store/workspace-data.js';
import { loadWorkspaceBundle } from './advisor.js';

const accountSchema = z.object({
  bankName: z.string().trim().min(2).max(60),
  accountKind: z.enum(['bank', 'card']).default('bank'),
  last4: z.string().trim().regex(/^\d{4}$/, 'Enter exact 4 digits'),
  label: z.string().trim().max(50).optional(),
});

const syncBodySchema = z.object({
  mode: z.enum(['auto', 'demo']).optional().default('auto'),
});

/**
 * Builds `/api/integrations/gmail/*` router.
 * Callback is public (OAuth browser redirect verified by signed state); all other routes require auth.
 */
export function buildGmailRouter(): Router {
  const router = Router();
  const readLimiter = createRateLimiter('gmail.read', RATE_LIMITS.defaultReadPerMin);
  const writeLimiter = createRateLimiter('gmail.write', RATE_LIMITS.decisionPerMin);

  // Public Google OAuth redirect handler (tenancy validated solely via signed single-use state)
  router.get('/callback', readLimiter, async (req: Request, res: Response) => {
    const errParam = typeof req.query.error === 'string' ? req.query.error : '';
    if (errParam) {
      res.redirect(`/?section=settings&gmail=denied`);
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const stateRaw = typeof req.query.state === 'string' ? req.query.state : '';
    const verified = verifyGoogleOAuthState(stateRaw);
    if (!verified || !code) {
      res.status(400).send('Invalid or expired Gmail OAuth state.');
      return;
    }

    try {
      const existing = await getGmailConnection(verified.workspaceId);
      if (existing.pendingStateId !== verified.nonce) {
        res.status(409).send('Gmail OAuth state already redeemed or expired.');
        return;
      }

      const tokens = await exchangeGoogleAuthCode(code);
      const prevTokens = openTokenBlob<StoredGoogleTokenBundle>(existing.encryptedTokenBlob);
      const merged: StoredGoogleTokenBundle = {
        accessToken: tokens.accessToken,
        accessTokenExpiresAt: tokens.accessTokenExpiresAt,
        refreshToken: tokens.refreshToken ?? prevTokens?.refreshToken,
      };

      await saveGmailConnection({
        ...existing,
        workspaceId: verified.workspaceId,
        status: 'connected',
        pendingStateId: undefined,
        encryptedTokenBlob: sealTokenBlob(merged as unknown as Record<string, unknown>),
        updatedAt: new Date().toISOString(),
      });

      res.redirect(`/?section=settings&gmail=connected`);
    } catch (err) {
      logError('gmail.callback_failed', err, { workspaceId: verified.workspaceId });
      res.redirect(`/?section=settings&gmail=error`);
    }
  });

  // All routes below require authenticated workspace session
  router.use(requireAuthenticatedWorkspace);

  router.get('/status', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    try {
      const [conn, bankAccounts, wsInvoices, receivables] = await Promise.all([
        getGmailConnection(workspaceId),
        listWorkspaceBankAccounts(workspaceId),
        getStore().listInvoices(workspaceId, 50),
        listWorkspaceReceivables(workspaceId),
      ]);
      const alerts = await reconcileWorkspaceBankAlerts(workspaceId, wsInvoices.items, receivables);
      res.json({
        oauthConfigured: isGmailOAuthConfigured(),
        connection: {
          status: conn.status,
          connectedEmail: conn.connectedEmail ?? null,
          lastSyncAt: conn.lastSyncAt ?? null,
          lastSyncSummary: conn.lastSyncSummary ?? null,
        },
        bankAccounts,
        alerts,
        pendingCreditMatchesCount: alerts.filter(
          (a) => a.side === 'CREDIT' && a.status === 'MATCHED_PENDING_CONFIRM',
        ).length,
        bankPaidConflictsCount: alerts.filter(
          (a) => a.side === 'DEBIT' && Boolean(a.matchedInvoiceId) && a.status !== 'DISMISSED',
        ).length,
      });
    } catch (err) {
      logError('gmail.status_failed', err, { workspaceId });
      res.status(503).json({
        error: { code: 'GMAIL_STATUS_FAILED', message: 'Could not load inbox & bank alerts status.' },
      });
    }
  });

  router.post('/accounts', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = accountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_BANK_DIGITS',
          message: parsed.error.issues[0]?.message || 'Enter bank name and exact 4 digits.',
        },
      });
      return;
    }
    try {
      const account = await addWorkspaceBankAccount({
        workspaceId,
        bankName: parsed.data.bankName,
        accountKind: parsed.data.accountKind,
        last4: parsed.data.last4,
        label: parsed.data.label,
      });
      const actor = getActorContext(req);
      await recordWorkspaceActivity({
        workspaceId,
        action: 'BANK_DIGITS_ADDED',
        entityType: 'profile',
        entityId: account.id,
        summary: `Added ${account.bankName} **${account.last4} (${account.accountKind}) for alert matching`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      const bankAccounts = await listWorkspaceBankAccounts(workspaceId);
      res.status(201).json({ ok: true, account, bankAccounts });
    } catch (err) {
      res.status(400).json({
        error: {
          code: 'BANK_ACCOUNT_ADD_FAILED',
          message: err instanceof Error ? err.message : 'Could not save bank digits.',
        },
      });
    }
  });

  router.delete('/accounts/:id', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const id = String(req.params.id ?? '').trim();
    if (!id) {
      res.status(400).json({ error: { code: 'MISSING_ID', message: 'Account id required.' } });
      return;
    }
    await removeWorkspaceBankAccount(workspaceId, id);
    const bankAccounts = await listWorkspaceBankAccounts(workspaceId);
    res.json({ ok: true, bankAccounts });
  });

  router.get('/authorize', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    if (!isGmailOAuthConfigured()) {
      res.status(503).json({
        error: {
          code: 'GMAIL_OAUTH_NOT_CONFIGURED',
          message:
            'Google OAuth Client ID/Secret not configured on Cloud Run yet. You can run Business Inbox Sync right away without credentials.',
        },
      });
      return;
    }
    const session = getAuthSession(req);
    const { state, nonce } = mintGoogleOAuthState({
      workspaceId,
      userId: session?.userId ?? 'owner',
    });
    const existing = await getGmailConnection(workspaceId);
    await saveGmailConnection({
      ...existing,
      workspaceId,
      pendingStateId: nonce,
      updatedAt: new Date().toISOString(),
    });
    res.json({ authorizeUrl: buildGoogleAuthorizeUrl(state) });
  });

  router.post('/sync', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = syncBodySchema.safeParse(req.body ?? {});
    const mode = parsed.success ? parsed.data.mode : 'auto';
    const actor = getActorContext(req);
    logCall('POST /api/integrations/gmail/sync', { workspaceId, mode });

    try {
      const syncRes = await syncWorkspaceInbox({
        workspaceId,
        actorName: actor.name,
        actorRole: actor.role,
        mode,
      });
      const b = await loadWorkspaceBundle(workspaceId);
      res.json({
        ok: true,
        ...syncRes,
        summaryData: buildWorkspaceFinancialSummary(
          b.invoices,
          b.receivables,
          b.filings,
          b.brainFacts,
          b.itcDecisions,
          b.chats,
          b.profile.openingCashPaise,
        ),
      });
    } catch (err) {
      logError('gmail.sync_failed', err, { workspaceId });
      res.status(502).json({
        error: {
          code: 'GMAIL_SYNC_FAILED',
          message: err instanceof Error ? err.message : 'Inbox sync failed.',
        },
      });
    }
  });

  router.post('/alerts/:id/confirm', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const alertId = String(req.params.id ?? '').trim();
    const alerts = await listWorkspaceBankAlerts(workspaceId);
    const alert = alerts.find((a) => a.id === alertId);
    if (!alert) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Bank alert not found.' } });
      return;
    }

    const updated = await updateBankAlertStatus(workspaceId, alertId, 'CONFIRMED');
    if (alert.side === 'CREDIT' && alert.matchedReceivableId) {
      await markReceivablePaid(workspaceId, alert.matchedReceivableId);
    }

    const actor = getActorContext(req);
    await recordWorkspaceActivity({
      workspaceId,
      action: alert.side === 'CREDIT' ? 'BANK_CREDIT_CONFIRMED' : 'BANK_DEBIT_ACKNOWLEDGED',
      entityType: alert.side === 'CREDIT' ? 'receivable' : 'bill',
      entityId: alert.matchedReceivableId ?? alert.matchedInvoiceId ?? alert.id,
      summary: `Confirmed ${alert.bankName} **${alert.last4} ${alert.side} ${alert.amountFormatted} (UTR ${alert.referenceUtr})`,
      actorName: actor.name,
      actorRole: actor.role,
    });

    const b = await loadWorkspaceBundle(workspaceId);
    res.json({
      ok: true,
      alert: updated,
      summary: buildWorkspaceFinancialSummary(
        b.invoices,
        b.receivables,
        b.filings,
        b.brainFacts,
        b.itcDecisions,
        b.chats,
        b.profile.openingCashPaise,
      ),
    });
  });

  router.post('/alerts/:id/dismiss', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const alertId = String(req.params.id ?? '').trim();
    const updated = await updateBankAlertStatus(workspaceId, alertId, 'DISMISSED');
    if (!updated) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Bank alert not found.' } });
      return;
    }
    res.json({ ok: true, alert: updated });
  });

  router.post('/disconnect', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const conn = await getGmailConnection(workspaceId);
    const tokens = openTokenBlob<StoredGoogleTokenBundle>(conn.encryptedTokenBlob);
    if (tokens?.refreshToken) {
      await revokeGoogleToken(tokens.refreshToken);
    } else if (tokens?.accessToken) {
      await revokeGoogleToken(tokens.accessToken);
    }
    await saveGmailConnection({
      workspaceId,
      status: 'disconnected',
      updatedAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  });

  return router;
}
