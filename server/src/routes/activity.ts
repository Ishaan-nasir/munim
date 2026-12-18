/**
 * Feature: Unified Review Queue, Named History Timeline, Alerts & Global Search (`routes/activity.ts`)
 * Use Cases:
 * - `GET /api/activity/review-queue`: Consolidates pending bills, overdue customer receivables,
 *   and due/overdue GST filings into a single action queue with counts.
 * - `GET /api/activity/history`: Returns chronological audit timeline of who approved/rejected/voided/edited.
 * - `GET /api/activity/notifications`: Generates actionable alerts filtered by workspace alert preferences.
 * - `GET /api/activity/search?q=...`: Unified search across bills, vendors, receivables, filings, and chats.
 */
import { Router, type Request, type Response } from 'express';
import { logCall, logError } from '../config/logger.js';
import { RATE_LIMITS } from '../config/models.js';
import { createRateLimiter, getWorkspaceId } from '../middleware/security.js';
import { listWorkspaceBankAlerts } from '../integrations/gmail-store.js';
import { listWorkspaceActivity } from '../store/account-store.js';
import { getStore } from '../store/index.js';
import { loadWorkspaceBundle } from './advisor.js';

export interface ReviewQueueItem {
  id: string;
  kind: 'bill' | 'receivable' | 'gst' | 'bank_alert';
  title: string;
  subtitle: string;
  amountFormatted: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  targetId: string;
  actionLabel: string;
}

export interface HistoryTimelineEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actorLabel: string;
  createdAt: string;
}

export interface WorkspaceAlertItem {
  id: string;
  category: 'bill' | 'gst' | 'receivable';
  severity: 'HIGH' | 'MEDIUM';
  title: string;
  detail: string;
  targetSection: 'documents' | 'gst' | 'receivables';
  targetId?: string;
}

/**
 * Builds the Express router for `/api/activity/*`.
 */
export function buildActivityRouter(): Router {
  const router = Router();
  const readLimiter = createRateLimiter('activity.read', RATE_LIMITS.defaultReadPerMin);

  router.get('/review-queue', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    logCall('GET /api/activity/review-queue', { workspaceId });
    try {
      const [b, bankAlerts] = await Promise.all([
        loadWorkspaceBundle(workspaceId),
        listWorkspaceBankAlerts(workspaceId),
      ]);
      const items: ReviewQueueItem[] = [];

      const pendingBankAlerts = bankAlerts.filter((a) => a.status === 'MATCHED_PENDING_CONFIRM');
      for (const al of pendingBankAlerts) {
        items.push({
          id: `rq_bank_${al.id}`,
          kind: 'bank_alert',
          title: `${al.bankName} **${al.last4} ${al.side} · ${al.counterparty}`,
          subtitle:
            al.side === 'CREDIT'
              ? `UTR ${al.referenceUtr} matches open receivable #${al.matchedReceivableNumber ?? 'invoice'} — confirm paid`
              : `UTR ${al.referenceUtr} matches supplier bill #${al.matchedInvoiceNumber ?? 'bill'} — possible already-paid duplicate`,
          amountFormatted: al.amountFormatted,
          severity: al.side === 'DEBIT' ? 'HIGH' : 'MEDIUM',
          targetId: al.id,
          actionLabel: al.side === 'CREDIT' ? 'Confirm paid' : 'Inspect conflict',
        });
      }

      const riskRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
      const pendingBills = b.invoices
        .filter((i) => i.status === 'PENDING_APPROVAL')
        .sort((a, c) => riskRank[a.verdict.tier] - riskRank[c.verdict.tier]);

      for (const bill of pendingBills) {
        const failed = bill.checks.find((c) => !c.pass)?.detail;
        items.push({
          id: `rq_bill_${bill.id}`,
          kind: 'bill',
          title: `${bill.supplierName} · #${bill.invoiceNumberRaw}`,
          subtitle: failed || `Bill dated ${bill.invoiceDate} awaiting approval`,
          amountFormatted: bill.grandTotalFormatted,
          severity: bill.verdict.tier,
          targetId: bill.id,
          actionLabel: bill.verdict.tier === 'HIGH' ? 'Hold & review' : 'Review & approve',
        });
      }

      const overdueRec = b.receivables.filter((r) => r.status === 'OVERDUE');
      for (const rec of overdueRec) {
        items.push({
          id: `rq_rec_${rec.id}`,
          kind: 'receivable',
          title: `${rec.partyName} · #${rec.invoiceNumber}`,
          subtitle: `${rec.daysOverdue} days overdue (due ${rec.dueDate})`,
          amountFormatted: rec.amountFormatted,
          severity: rec.daysOverdue >= 15 ? 'HIGH' : 'MEDIUM',
          targetId: rec.id,
          actionLabel: 'Draft reminder',
        });
      }

      const urgentFilings = b.filings.filter((f) => f.status === 'OVERDUE' || f.status === 'DUE_SOON');
      for (const fil of urgentFilings) {
        items.push({
          id: `rq_gst_${fil.id}`,
          kind: 'gst',
          title: `${fil.returnType} · ${fil.periodLabel}`,
          subtitle: `${fil.status === 'OVERDUE' ? 'Overdue' : 'Due'} on ${fil.dueDate}`,
          amountFormatted: fil.outputTaxFormatted,
          severity: fil.status === 'OVERDUE' ? 'HIGH' : 'MEDIUM',
          targetId: fil.id,
          actionLabel: 'Prepare 3B draft',
        });
      }

      res.json({
        totalCount: items.length,
        pendingBillsCount: pendingBills.length,
        overdueReceivablesCount: overdueRec.length,
        urgentFilingsCount: urgentFilings.length,
        bankAlertsCount: pendingBankAlerts.length,
        items,
      });
    } catch (err) {
      logError('activity.review_queue_failed', err, { workspaceId });
      res.status(503).json({
        error: { code: 'REVIEW_QUEUE_FAILED', message: 'Could not load review queue.' },
      });
    }
  });

  router.get('/history', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    logCall('GET /api/activity/history', { workspaceId });
    try {
      const [storeEvents, wsActivity] = await Promise.all([
        getStore().listAuditEvents(workspaceId, 50),
        listWorkspaceActivity(workspaceId, 50),
      ]);

      const entries: HistoryTimelineEntry[] = [
        ...wsActivity.map((e) => ({
          id: e.id,
          action: e.action,
          entityType: e.entityType,
          entityId: e.entityId,
          summary: e.summary,
          actorLabel: `${e.actorName} (${e.actorRole})`,
          createdAt: e.createdAt,
        })),
        ...storeEvents.map((e) => {
          const metaActor =
            typeof e.metadata?.actorLabel === 'string' && e.metadata.actorLabel
              ? e.metadata.actorLabel
              : e.actor;
          const decision =
            typeof e.metadata?.decision === 'string' ? ` (${e.metadata.decision})` : '';
          const reason = typeof e.metadata?.reason === 'string' ? `: ${e.metadata.reason}` : '';
          return {
            id: e.id,
            action: e.action,
            entityType: 'bill',
            entityId: e.invoiceId,
            summary: `${e.action}${decision} on ${e.invoiceId}${reason}`,
            actorLabel: metaActor,
            createdAt: e.createdAt,
          };
        }),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      res.json({ items: entries.slice(0, 80) });
    } catch (err) {
      logError('activity.history_failed', err, { workspaceId });
      res.status(503).json({
        error: { code: 'HISTORY_FAILED', message: 'Could not load activity history.' },
      });
    }
  });

  router.get('/notifications', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    logCall('GET /api/activity/notifications', { workspaceId });
    try {
      const b = await loadWorkspaceBundle(workspaceId);
      const prefs = b.profile.alertPreferences;
      const items: WorkspaceAlertItem[] = [];

      if (prefs.highRiskBills) {
        for (const inv of b.invoices) {
          if (inv.status === 'PENDING_APPROVAL' && inv.verdict.tier === 'HIGH') {
            items.push({
              id: `al_bill_${inv.id}`,
              category: 'bill',
              severity: 'HIGH',
              title: `Hold payment: ${inv.supplierName}`,
              detail: `#${inv.invoiceNumberRaw} (${inv.grandTotalFormatted}) failed high-severity verification checks.`,
              targetSection: 'documents',
              targetId: inv.id,
            });
          }
        }
      }

      if (prefs.gstDueReminders) {
        for (const fil of b.filings) {
          if (fil.status === 'DUE_SOON' || fil.status === 'OVERDUE') {
            items.push({
              id: `al_gst_${fil.id}`,
              category: 'gst',
              severity: fil.status === 'OVERDUE' ? 'HIGH' : 'MEDIUM',
              title: `${fil.returnType} (${fil.periodLabel}) ${fil.status === 'OVERDUE' ? 'overdue' : 'due'}`,
              detail: `Due ${fil.dueDate} · Output tax ${fil.outputTaxFormatted}.`,
              targetSection: 'gst',
              targetId: fil.id,
            });
          }
        }
      }

      if (prefs.overdueReceivables) {
        for (const rec of b.receivables) {
          if (rec.status === 'OVERDUE') {
            items.push({
              id: `al_rec_${rec.id}`,
              category: 'receivable',
              severity: rec.daysOverdue >= 15 ? 'HIGH' : 'MEDIUM',
              title: `${rec.partyName} overdue ${rec.daysOverdue}d`,
              detail: `Invoice #${rec.invoiceNumber} for ${rec.amountFormatted} pending since ${rec.dueDate}.`,
              targetSection: 'receivables',
              targetId: rec.id,
            });
          }
        }
      }

      res.json({ unreadCount: items.length, items });
    } catch (err) {
      logError('activity.notifications_failed', err, { workspaceId });
      res.status(503).json({
        error: { code: 'NOTIFICATIONS_FAILED', message: 'Could not load notifications.' },
      });
    }
  });

  router.get('/search', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const q = String(req.query.q ?? '').trim().toLowerCase();
    logCall('GET /api/activity/search', { workspaceId, qLen: q.length });

    try {
      const b = await loadWorkspaceBundle(workspaceId);
      if (!q) {
        res.json({ bills: [], receivables: [], filings: [], brain: [], chats: [] });
        return;
      }

      const bills = b.invoices
        .filter(
          (i) =>
            i.status !== 'VOIDED' &&
            `${i.supplierName} ${i.supplierGstin} ${i.invoiceNumberRaw} ${i.grandTotalFormatted}`
              .toLowerCase()
              .includes(q),
        )
        .slice(0, 10)
        .map((i) => ({
          id: i.id,
          supplierName: i.supplierName,
          invoiceNumber: i.invoiceNumberRaw,
          amountFormatted: i.grandTotalFormatted,
          status: i.status,
          tier: i.verdict.tier,
        }));

      const receivables = b.receivables
        .filter((r) =>
          `${r.partyName} ${r.partyGstin} ${r.invoiceNumber} ${r.amountFormatted}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 10);

      const filings = b.filings
        .filter((f) =>
          `${f.returnType} ${f.periodLabel} ${f.arn ?? ''} ${f.status}`.toLowerCase().includes(q),
        )
        .slice(0, 10);

      const brain = b.brainFacts
        .filter((f) => `${f.category} ${f.text}`.toLowerCase().includes(q))
        .slice(0, 10);

      const chats = b.chats
        .filter((c) =>
          `${c.title} ${c.summaryNote} ${c.messages.map((m) => m.text).join(' ')}`
            .toLowerCase()
            .includes(q),
        )
        .slice(0, 10)
        .map((c) => ({
          id: c.id,
          title: c.title,
          summaryNote: c.summaryNote,
          updatedAt: c.updatedAt,
        }));

      res.json({ bills, receivables, filings, brain, chats });
    } catch (err) {
      logError('activity.search_failed', err, { workspaceId });
      res.status(503).json({
        error: { code: 'SEARCH_FAILED', message: 'Workspace search failed.' },
      });
    }
  });

  return router;
}
