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
    const rawQ = String(req.query.q ?? '').trim();
    const q = rawQ.toLowerCase();
    logCall('GET /api/activity/search', { workspaceId, qLen: q.length });

    try {
      const [b, bankAlerts] = await Promise.all([
        loadWorkspaceBundle(workspaceId),
        listWorkspaceBankAlerts(workspaceId),
      ]);
      if (!q) {
        res.json({
          bills: [],
          bankAlerts: [],
          reviewQueue: [],
          receivables: [],
          filings: [],
          brain: [],
          chats: [],
        });
        return;
      }

      const SYNONYMS: Array<{ keys: string[]; expand: string[] }> = [
        { keys: ['fraud', 'fake', 'scam', 'trap', 'bad', 'risk', 'hold', 'galat'], expand: ['high', 'mismatch', 'duplicate', 'invalid'] },
        { keys: ['due', 'dues', 'owe', 'owes', 'unpaid', 'overdue', 'udhar', 'baki', 'remind', 'reminder'], expand: ['overdue', 'unpaid', 'receivable', 'msme'] },
        { keys: ['tax', 'gst', 'gstr', 'return', 'filing', 'itc', 'credit'], expand: ['gstr', 'gst', 'itc', 'output'] },
        { keys: ['bank', 'utr', 'hdfc', 'icici', 'neft', 'upi', 'debit', 'credit', 'paid', 'payment'], expand: ['hdfc', 'icici', 'utr', 'debit', 'credit', 'neft'] },
        { keys: ['rule', 'limit', 'ceiling', 'ca', 'udyam', 'memory', 'accountant'], expand: ['rule', 'ca', 'udyam', 'ceiling'] },
      ];

      const levenshtein = (a: string, c: string): number => {
        if (Math.abs(a.length - c.length) > 2) return 99;
        const m = a.length;
        const n = c.length;
        const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
        for (let i = 1; i <= m; i += 1) {
          let prev = dp[0]!;
          dp[0] = i;
          for (let j = 1; j <= n; j += 1) {
            const temp = dp[j]!;
            const cost = a[i - 1] === c[j - 1] ? 0 : 1;
            dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
            prev = temp;
          }
        }
        return dp[n]!;
      };

      const bigrams = (s: string): Set<string> => {
        const out = new Set<string>();
        for (let i = 0; i < s.length - 1; i += 1) out.add(s.slice(i, i + 2));
        return out;
      };

      const diceScore = (a: string, c: string): number => {
        if (a.length < 2 || c.length < 2) return 0;
        const ba = bigrams(a);
        const bc = bigrams(c);
        let hits = 0;
        for (const g of ba) if (bc.has(g)) hits += 1;
        return (2 * hits) / (ba.size + bc.size);
      };

      const queryTokens = q
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2);
      const expandedTokens = new Set<string>(queryTokens);
      for (const tok of queryTokens) {
        for (const grp of SYNONYMS) {
          if (grp.keys.some((k) => k === tok || (tok.length >= 4 && levenshtein(tok, k) <= 1))) {
            grp.expand.forEach((e) => expandedTokens.add(e));
          }
        }
      }

      const scoreText = (haystackRaw: string): number => {
        const hay = haystackRaw.toLowerCase();
        if (!hay) return 0;
        if (hay.includes(q)) return 100;
        const words = hay.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
        let total = 0;
        for (const tok of expandedTokens) {
          const isPrimary = queryTokens.includes(tok);
          const wMul = isPrimary ? 1 : 0.65;
          if (hay.includes(tok)) {
            total += 40 * wMul;
            continue;
          }
          if (tok.length >= 4) {
            const maxDist = tok.length >= 6 ? 2 : 1;
            let best = 0;
            for (const w of words) {
              if (levenshtein(tok, w) <= maxDist) {
                best = Math.max(best, 28);
                break;
              }
              const d = diceScore(tok, w);
              if (d >= 0.45) best = Math.max(best, Math.round(d * 26));
            }
            total += best * wMul;
          }
        }
        return total;
      };

      const bills = b.invoices
        .filter((i) => i.status !== 'VOIDED')
        .map((i) => ({
          score: scoreText(
            `${i.supplierName} ${i.supplierGstin} ${i.invoiceNumberRaw} ${i.grandTotalFormatted} ${i.status} ${i.verdict.tier} ${i.checks.filter((c) => !c.pass).map((c) => c.detail).join(' ')}`,
          ),
          item: {
            id: i.id,
            supplierName: i.supplierName,
            invoiceNumber: i.invoiceNumberRaw,
            amountFormatted: i.grandTotalFormatted,
            status: i.status,
            tier: i.verdict.tier,
          },
        }))
        .filter((x) => x.score > 0)
        .sort((a, c) => c.score - a.score)
        .slice(0, 8)
        .map((x) => x.item);

      const matchedAlerts = bankAlerts
        .map((al) => ({
          score: scoreText(
            `${al.bankName} ${al.last4} ${al.side} ${al.counterparty} ${al.amountFormatted} ${al.referenceUtr} bank alert utr`,
          ),
          item: {
            id: al.id,
            bankName: al.bankName,
            last4: al.last4,
            side: al.side,
            counterparty: al.counterparty,
            amountFormatted: al.amountFormatted,
            referenceUtr: al.referenceUtr,
            status: al.status,
          },
        }))
        .filter((x) => x.score > 0)
        .sort((a, c) => c.score - a.score)
        .slice(0, 6)
        .map((x) => x.item);

      const receivables = b.receivables
        .map((r) => ({
          score: scoreText(
            `${r.partyName} ${r.partyGstin} ${r.invoiceNumber} ${r.amountFormatted} ${r.status} receivable overdue due`,
          ),
          item: r,
        }))
        .filter((x) => x.score > 0)
        .sort((a, c) => c.score - a.score)
        .slice(0, 8)
        .map((x) => x.item);

      const reviewQueue = [
        ...bills
          .filter((bi) => bi.status === 'PENDING_APPROVAL')
          .map((bi) => ({
            id: `rq_bill_${bi.id}`,
            kind: 'bill' as const,
            title: `${bi.supplierName} #${bi.invoiceNumber}`,
            subtitle: `${bi.tier} risk bill awaiting approval`,
            amountFormatted: bi.amountFormatted,
            targetId: bi.id,
          })),
        ...matchedAlerts
          .filter((al) => al.status === 'MATCHED_PENDING_CONFIRM')
          .map((al) => ({
            id: `rq_bank_${al.id}`,
            kind: 'bank_alert' as const,
            title: `${al.bankName} **${al.last4} ${al.side}`,
            subtitle: `${al.counterparty} · UTR ${al.referenceUtr}`,
            amountFormatted: al.amountFormatted,
            targetId: al.id,
          })),
      ].slice(0, 6);

      const filings = b.filings
        .map((f) => ({
          score: scoreText(`${f.returnType} ${f.periodLabel} ${f.arn ?? ''} ${f.status} gst tax filing`),
          item: f,
        }))
        .filter((x) => x.score > 0)
        .sort((a, c) => c.score - a.score)
        .slice(0, 6)
        .map((x) => x.item);

      const brain = b.brainFacts
        .map((f) => ({
          score: scoreText(`${f.category} ${f.text} memory rule`),
          item: f,
        }))
        .filter((x) => x.score > 0)
        .sort((a, c) => c.score - a.score)
        .slice(0, 6)
        .map((x) => x.item);

      const chats = b.chats
        .map((c) => ({
          score: scoreText(`${c.title} ${c.summaryNote} ${c.messages.map((m) => m.text).join(' ')}`),
          item: {
            id: c.id,
            title: c.title,
            summaryNote: c.summaryNote,
            updatedAt: c.updatedAt,
          },
        }))
        .filter((x) => x.score > 0)
        .sort((a, c) => c.score - a.score)
        .slice(0, 6)
        .map((x) => x.item);

      res.json({ bills, bankAlerts: matchedAlerts, reviewQueue, receivables, filings, brain, chats });
    } catch (err) {
      logError('activity.search_failed', err, { workspaceId });
      res.status(503).json({
        error: { code: 'SEARCH_FAILED', message: 'Workspace search failed.' },
      });
    }
  });

  return router;
}
