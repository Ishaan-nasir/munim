/**
 * Feature: Persistent Multi-Document Advisor, Receivables, GSTR-3B ITC & Brain Routes (`routes/advisor.ts`)
 * Use Cases:
 * - `GET /api/advisor/summary`: Unified workspace totals, Payables/Receivables w/ MSME interest,
 *   GSTR-3B Keep/Reverse ITC draft, 13-week Cash Insights, Company Brain & Tree index stats.
 * - `POST /api/advisor/ask`: Structured ledger advisor Q&A with clickable source citations.
 * - `GET /api/advisor/export/purchase-register.csv`: 1-tap CA Purchase Register CSV export.
 * - `POST /api/advisor/gst/itc-decision`, `POST /api/advisor/receivables/:id/*`, `/api/advisor/brain`.
 */
import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  askWorkspaceAdvisor,
  buildReminderDraftForReceivable,
  buildWorkspaceFinancialSummary,
  renderPurchaseRegisterCsv,
} from '../advisor/ledger-advisor.js';
import { listWorkspaceBankAlerts, updateBankAlertStatus } from '../integrations/gmail-store.js';
import { logCall, logError } from '../config/logger.js';
import { RATE_LIMITS } from '../config/models.js';
import {
  createRateLimiter,
  getActorContext,
  getWorkspaceId,
} from '../middleware/security.js';
import { getBusinessProfile, recordWorkspaceActivity } from '../store/account-store.js';
import { getStore } from '../store/index.js';
import {
  addWorkspaceBrainFact,
  appendChatExchange,
  appendVoiceTranscript,
  createWorkspaceChat,
  getWorkspaceChat,
  getWorkspaceItcDecisions,
  listWorkspaceBrainFacts,
  listWorkspaceChats,
  listWorkspaceGstFilings,
  listWorkspaceReceivables,
  markReceivablePaid,
  recordReminderAction,
  setWorkspaceItcDecision,
  toggleWorkspaceChatStar,
} from '../store/workspace-data.js';

const askRequestSchema = z.object({
  question: z.string().trim().min(2).max(2000),
  activeInvoiceId: z.string().trim().max(80).optional(),
  chatId: z.string().trim().max(80).optional(),
});

const createChatSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
});

const voiceTranscriptSchema = z.object({
  chatId: z.string().trim().max(80).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(4000),
        ts: z.string().max(64).optional(),
        toolUsed: z.string().max(80).optional(),
        citations: z.array(z.record(z.string(), z.unknown())).max(10).optional(),
        figures: z.array(z.object({ label: z.string().max(120), value: z.string().max(120) })).max(10).optional(),
        askNext: z.array(z.string().max(200)).max(6).optional(),
        reminderDraft: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .min(1)
    .max(40),
});

const itcDecisionSchema = z.object({
  invoiceId: z.string().trim().min(3).max(80),
  decision: z.enum(['KEEP', 'REVERSE']),
});

const draftReminderSchema = z.object({
  tone: z.enum(['friendly', 'firm', 'final']).optional().default('friendly'),
});

const logReminderSchema = z.object({
  channel: z.enum(['email', 'whatsapp', 'copy']),
  subject: z.string().trim().min(2).max(300),
});

const brainFactSchema = z.object({
  text: z.string().trim().min(3).max(400),
  category: z.enum(['rule', 'udyam', 'ca', 'vendor', 'general']).optional().default('rule'),
});

const queueActionSchema = z.object({
  kind: z.enum(['send_reminder', 'confirm_bank_alert', 'mark_receivable_paid', 'approve_bill']),
  targetId: z.string().trim().min(1).max(120),
  delayMs: z.number().int().min(100).max(15000).optional().default(5000),
  payload: z
    .object({
      channel: z.enum(['email', 'whatsapp', 'copy']).optional(),
      subject: z.string().trim().max(300).optional(),
      toEmail: z.string().trim().max(160).optional(),
      body: z.string().trim().max(2000).optional(),
      label: z.string().trim().max(160).optional(),
    })
    .optional(),
});

interface QueuedActionEntry {
  actionId: string;
  workspaceId: string;
  kind: z.infer<typeof queueActionSchema>['kind'];
  targetId: string;
  status: 'QUEUED' | 'DISPATCHED' | 'CANCELLED' | 'FAILED';
  createdAtIso: string;
  executeAtIso: string;
  dispatchedAtIso?: string;
  error?: string;
  timer?: ReturnType<typeof setTimeout>;
}

const queuedActionsMap = new Map<string, QueuedActionEntry>();

/**
 * Loads all workspace persistence branches in parallel.
 */
export async function loadWorkspaceBundle(workspaceId: string) {
  const [listed, receivables, filings, brainFacts, itcDecisions, chats, profile, bankAlerts] =
    await Promise.all([
      getStore().listInvoices(workspaceId, 50),
      listWorkspaceReceivables(workspaceId),
      listWorkspaceGstFilings(workspaceId),
      listWorkspaceBrainFacts(workspaceId),
      getWorkspaceItcDecisions(workspaceId),
      listWorkspaceChats(workspaceId),
      getBusinessProfile(workspaceId),
      listWorkspaceBankAlerts(workspaceId),
    ]);
  return {
    invoices: listed.items,
    receivables,
    filings,
    brainFacts,
    itcDecisions,
    chats,
    profile,
    bankAlerts,
  };
}

/**
 * Builds the Express router for `/api/advisor/*`.
 */
export function buildAdvisorRouter(): Router {
  const router = Router();
  const readLimiter = createRateLimiter('advisor.read', RATE_LIMITS.defaultReadPerMin);
  const askLimiter = createRateLimiter('advisor.ask', RATE_LIMITS.voiceTurnPerMin);
  const writeLimiter = createRateLimiter('advisor.write', RATE_LIMITS.decisionPerMin);

  router.get('/summary', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    logCall('GET /api/advisor/summary', { workspaceId });
    try {
      const b = await loadWorkspaceBundle(workspaceId);
      res.json(
        buildWorkspaceFinancialSummary(
          b.invoices,
          b.receivables,
          b.filings,
          b.brainFacts,
          b.itcDecisions,
          b.chats,
          b.profile.openingCashPaise,
        ),
      );
    } catch (err) {
      logError('advisor.summary_failed', err, { workspaceId });
      res.status(500).json({
        error: { code: 'ADVISOR_SUMMARY_FAILED', message: 'Failed to aggregate ledger summary.' },
      });
    }
  });

  router.post('/ask', askLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = askRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_ADVISOR_QUERY',
          message: 'Provide a `question` between 2 and 2000 characters.',
        },
      });
      return;
    }

    logCall('POST /api/advisor/ask', { workspaceId, questionLen: parsed.data.question.length });
    try {
      const b = await loadWorkspaceBundle(workspaceId);
      const activeChat = parsed.data.chatId
        ? b.chats.find((c) => c.id === parsed.data.chatId)
        : undefined;
      const result = await askWorkspaceAdvisor({
        question: parsed.data.question,
        workspaceId,
        invoices: b.invoices,
        receivables: b.receivables,
        filings: b.filings,
        brainFacts: b.brainFacts,
        itcDecisions: b.itcDecisions,
        pastChats: b.chats,
        bankAlerts: b.bankAlerts,
        conversationHistory: activeChat?.messages,
        ...(parsed.data.activeInvoiceId ? { activeInvoiceId: parsed.data.activeInvoiceId } : {}),
      });
      const savedChat = await appendChatExchange({
        workspaceId,
        ...(parsed.data.chatId ? { chatId: parsed.data.chatId } : {}),
        userText: parsed.data.question,
        assistantMessage: {
          text: result.answer,
          toolUsed: result.toolUsed,
          modelUsed: result.modelUsed,
          source: result.source,
          citations: result.citations as unknown as Array<Record<string, unknown>>,
          figures: result.figures,
          askNext: result.askNext,
          ...(result.reminderDraft
            ? { reminderDraft: result.reminderDraft as unknown as Record<string, unknown> }
            : {}),
        },
      });
      res.json({
        ...result,
        chatId: savedChat.id,
        chatTitle: savedChat.title,
        chatStarred: savedChat.starred,
      });
    } catch (err) {
      logError('advisor.ask_failed', err, { workspaceId });
      res.status(500).json({
        error: { code: 'ADVISOR_ASK_FAILED', message: 'Could not query multi-document advisor.' },
      });
    }
  });

  router.post('/ask-stream', askLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = askRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_ADVISOR_QUERY',
          message: 'Provide a `question` between 2 and 2000 characters.',
        },
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // Paced SSE queue (~260ms/step) so ThoughtLine ticks visibly without dragging latency
    const STEP_MIN_GAP_MS = 260;
    let lastStepSentAt = 0;
    let stepChain: Promise<void> = Promise.resolve();
    const queuePacedStep = (step: { label: string; detail?: string }) => {
      stepChain = stepChain.then(async () => {
        const wait = Math.max(0, STEP_MIN_GAP_MS - (Date.now() - lastStepSentAt));
        if (wait > 0 && lastStepSentAt > 0) {
          await new Promise((r) => setTimeout(r, wait));
        }
        sendEvent('step', step);
        lastStepSentAt = Date.now();
      });
    };

    const streamStartMs = Date.now();
    try {
      queuePacedStep({ label: 'Opening workspace ledger context', detail: 'Loading Firestore branches' });
      const b = await loadWorkspaceBundle(workspaceId);
      const activeChat = parsed.data.chatId
        ? b.chats.find((c) => c.id === parsed.data.chatId)
        : undefined;
      const result = await askWorkspaceAdvisor({
        question: parsed.data.question,
        workspaceId,
        invoices: b.invoices,
        receivables: b.receivables,
        filings: b.filings,
        brainFacts: b.brainFacts,
        itcDecisions: b.itcDecisions,
        pastChats: b.chats,
        bankAlerts: b.bankAlerts,
        conversationHistory: activeChat?.messages,
        ...(parsed.data.activeInvoiceId ? { activeInvoiceId: parsed.data.activeInvoiceId } : {}),
        onStep: (step) => queuePacedStep(step),
      });
      // Wait for all paced steps to finish rendering before sending the final answer
      await stepChain;
      const savedChat = await appendChatExchange({
        workspaceId,
        ...(parsed.data.chatId ? { chatId: parsed.data.chatId } : {}),
        userText: parsed.data.question,
        assistantMessage: {
          text: result.answer,
          toolUsed: result.toolUsed,
          modelUsed: result.modelUsed,
          source: result.source,
          citations: result.citations as unknown as Array<Record<string, unknown>>,
          figures: result.figures,
          askNext: result.askNext,
          ...(result.reminderDraft
            ? { reminderDraft: result.reminderDraft as unknown as Record<string, unknown> }
            : {}),
        },
      });
      // Guarantee at least 6s total thinking window so steps remain readable; zero extra wait if already >= 6s
      const MIN_THINK_MS = 6000;
      const remainingMs = MIN_THINK_MS - (Date.now() - streamStartMs);
      if (remainingMs > 0) {
        await new Promise((r) => setTimeout(r, remainingMs));
      }
      sendEvent('done', {
        ...result,
        chatId: savedChat.id,
        chatTitle: savedChat.title,
        chatStarred: savedChat.starred,
      });
    } catch (err) {
      logError('advisor.ask_stream_failed', err, { workspaceId });
      sendEvent('error', { message: 'Could not complete advisor query right now.' });
    } finally {
      res.end();
    }
  });

  router.post('/actions/queue', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const actor = getActorContext(req);
    const parsed = queueActionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_ACTION_QUEUE',
          message: parsed.error.issues[0]?.message || 'Invalid delayed action payload.',
        },
      });
      return;
    }

    const actionId = `actq_${randomUUID().slice(0, 12)}`;
    const delayMs = parsed.data.delayMs;
    const nowMs = Date.now();
    const entry: QueuedActionEntry = {
      actionId,
      workspaceId,
      kind: parsed.data.kind,
      targetId: parsed.data.targetId,
      status: 'QUEUED',
      createdAtIso: new Date(nowMs).toISOString(),
      executeAtIso: new Date(nowMs + delayMs).toISOString(),
    };

    const runAction = async () => {
      const current = queuedActionsMap.get(actionId);
      if (!current || current.status !== 'QUEUED') return;
      try {
        if (parsed.data.kind === 'send_reminder') {
          if (parsed.data.targetId !== 'custom') {
            await recordReminderAction({
              workspaceId,
              receivableId: parsed.data.targetId,
              channel: parsed.data.payload?.channel ?? 'email',
              subject: parsed.data.payload?.subject ?? 'Payment Reminder',
            });
          }
          await recordWorkspaceActivity({
            workspaceId,
            action: 'REMINDER_DISPATCHED',
            entityType: 'receivable',
            entityId: parsed.data.targetId,
            summary: `Dispatched ${parsed.data.payload?.channel ?? 'email'} (${parsed.data.payload?.subject ?? parsed.data.targetId})${parsed.data.payload?.toEmail ? ` to ${parsed.data.payload.toEmail}` : ''} after 5s buffer`,
            actorName: actor.name,
            actorRole: actor.role,
          });
        } else if (parsed.data.kind === 'mark_receivable_paid') {
          await markReceivablePaid(workspaceId, parsed.data.targetId);
          await recordWorkspaceActivity({
            workspaceId,
            action: 'RECEIVABLE_MARKED_PAID',
            entityType: 'receivable',
            entityId: parsed.data.targetId,
            summary: `Marked receivable ${parsed.data.payload?.label ?? parsed.data.targetId} paid`,
            actorName: actor.name,
            actorRole: actor.role,
          });
        } else if (parsed.data.kind === 'confirm_bank_alert') {
          await updateBankAlertStatus(workspaceId, parsed.data.targetId, 'CONFIRMED');
          await recordWorkspaceActivity({
            workspaceId,
            action: 'BANK_ALERT_CONFIRMED',
            entityType: 'ingest',
            entityId: parsed.data.targetId,
            summary: `Confirmed bank alert ${parsed.data.payload?.label ?? parsed.data.targetId}`,
            actorName: actor.name,
            actorRole: actor.role,
          });
        } else if (parsed.data.kind === 'approve_bill') {
          await getStore().recordDecision({
            workspaceId,
            invoiceId: parsed.data.targetId,
            decision: 'APPROVED',
            actorLabel: actor.label,
          });
        }
        current.status = 'DISPATCHED';
        current.dispatchedAtIso = new Date().toISOString();
      } catch (err) {
        current.status = 'FAILED';
        current.error = err instanceof Error ? err.message : 'Action execution failed';
      } finally {
        current.timer = undefined;
      }
    };

    entry.timer = setTimeout(() => {
      void runAction();
    }, delayMs);
    queuedActionsMap.set(actionId, entry);

    logCall('POST /api/advisor/actions/queue', { workspaceId, actionId, kind: entry.kind, delayMs });
    res.status(202).json({
      ok: true,
      actionId,
      status: entry.status,
      executeAtIso: entry.executeAtIso,
      delayMs,
    });
  });

  router.post('/actions/:actionId/undo', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const actionId = String(req.params.actionId ?? '');
    const entry = queuedActionsMap.get(actionId);
    if (!entry || entry.workspaceId !== workspaceId) {
      res.status(404).json({ error: { code: 'ACTION_NOT_FOUND', message: 'Queued action not found.' } });
      return;
    }
    if (entry.status !== 'QUEUED') {
      res.status(409).json({
        error: {
          code: 'ACTION_ALREADY_FINALIZED',
          message: `Action already ${entry.status.toLowerCase()} and cannot be undone.`,
        },
        status: entry.status,
      });
      return;
    }
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.status = 'CANCELLED';
    logCall('POST /api/advisor/actions/:id/undo', { workspaceId, actionId });
    res.json({ ok: true, actionId, status: entry.status });
  });

  router.get('/actions/:actionId', readLimiter, (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const actionId = String(req.params.actionId ?? '');
    const entry = queuedActionsMap.get(actionId);
    if (!entry || entry.workspaceId !== workspaceId) {
      res.status(404).json({ error: { code: 'ACTION_NOT_FOUND', message: 'Action not found.' } });
      return;
    }
    res.json({
      actionId: entry.actionId,
      kind: entry.kind,
      status: entry.status,
      executeAtIso: entry.executeAtIso,
      ...(entry.dispatchedAtIso ? { dispatchedAtIso: entry.dispatchedAtIso } : {}),
      ...(entry.error ? { error: entry.error } : {}),
    });
  });

  router.get('/export/purchase-register.csv', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    logCall('GET /api/advisor/export/purchase-register.csv', { workspaceId });
    try {
      const [listed, itcDecisions] = await Promise.all([
        getStore().listInvoices(workspaceId, 50),
        getWorkspaceItcDecisions(workspaceId),
      ]);
      const csv = renderPurchaseRegisterCsv(listed.items, itcDecisions);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="munim-purchase-register.csv"');
      res.send(csv);
    } catch (err) {
      logError('advisor.csv_export_failed', err, { workspaceId });
      res.status(500).json({
        error: { code: 'CSV_EXPORT_FAILED', message: 'Failed to export Purchase Register CSV.' },
      });
    }
  });

  router.post('/gst/itc-decision', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = itcDecisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_ITC_DECISION', message: 'Provide valid invoiceId and KEEP/REVERSE.' },
      });
      return;
    }

    logCall('POST /api/advisor/gst/itc-decision', {
      workspaceId,
      invoiceId: parsed.data.invoiceId,
      decision: parsed.data.decision,
    });
    try {
      const actor = getActorContext(req);
      await setWorkspaceItcDecision(workspaceId, parsed.data.invoiceId, parsed.data.decision);
      await recordWorkspaceActivity({
        workspaceId,
        action: 'ITC_DECISION_UPDATED',
        entityType: 'gst',
        entityId: parsed.data.invoiceId,
        summary: `Set GSTR-3B ITC decision to ${parsed.data.decision} for ${parsed.data.invoiceId}`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      const b = await loadWorkspaceBundle(workspaceId);
      res.json({
        ok: true,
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
    } catch (err) {
      logError('advisor.itc_decision_failed', err, { workspaceId });
      res.status(500).json({
        error: { code: 'ITC_DECISION_FAILED', message: 'Could not update GSTR-3B ITC decision.' },
      });
    }
  });

  router.get('/receivables', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const receivables = await listWorkspaceReceivables(workspaceId);
    res.json({ items: receivables });
  });

  router.get('/gst-filings', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const filings = await listWorkspaceGstFilings(workspaceId);
    res.json({ filings });
  });

  router.post('/receivables/:id/draft-reminder', askLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const recId = String(req.params.id ?? '');
    const parsed = draftReminderSchema.safeParse(req.body ?? {});
    const tone = parsed.success ? parsed.data.tone : 'friendly';
    logCall('POST /api/advisor/receivables/:id/draft-reminder', { workspaceId, recId, tone });

    try {
      const receivables = await listWorkspaceReceivables(workspaceId);
      const target = receivables.find((r) => r.id === recId);
      if (!target) {
        res.status(404).json({ error: { code: 'RECEIVABLE_NOT_FOUND', message: 'Receivable not found.' } });
        return;
      }
      if (target.status === 'PAID') {
        res.status(409).json({
          error: {
            code: 'ALREADY_PAID',
            message: `Invoice ${target.invoiceNumber} is already settled (PAID).`,
          },
        });
        return;
      }
      const draft = await buildReminderDraftForReceivable(target, tone);
      res.json({ draft });
    } catch (err) {
      logError('advisor.draft_reminder_failed', err, { workspaceId, recId });
      res.status(500).json({
        error: { code: 'DRAFT_REMINDER_FAILED', message: 'Could not compose reminder draft.' },
      });
    }
  });

  router.post('/receivables/:id/log-reminder', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const recId = String(req.params.id ?? '');
    const parsed = logReminderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_REMINDER_LOG', message: 'Provide channel (email/whatsapp/copy) and subject.' },
      });
      return;
    }

    logCall('POST /api/advisor/receivables/:id/log-reminder', {
      workspaceId,
      recId,
      channel: parsed.data.channel,
    });
    const actor = getActorContext(req);
    const out = await recordReminderAction({
      workspaceId,
      receivableId: recId,
      channel: parsed.data.channel,
      subject: parsed.data.subject,
    });
    if (!out.ok) {
      res.status(404).json({ error: { code: 'RECEIVABLE_NOT_FOUND', message: 'Receivable not found.' } });
      return;
    }
    await recordWorkspaceActivity({
      workspaceId,
      action: 'REMINDER_LOGGED',
      entityType: 'receivable',
      entityId: recId,
      summary: `Logged ${parsed.data.channel} reminder (${parsed.data.subject})`,
      actorName: actor.name,
      actorRole: actor.role,
    });
    res.json(out);
  });

  router.post('/receivables/:id/mark-paid', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const recId = String(req.params.id ?? '');
    logCall('POST /api/advisor/receivables/:id/mark-paid', { workspaceId, recId });
    try {
      const actor = getActorContext(req);
      const updated = await markReceivablePaid(workspaceId, recId);
      if (!updated) {
        res.status(404).json({ error: { code: 'RECEIVABLE_NOT_FOUND', message: 'Receivable not found.' } });
        return;
      }
      await recordWorkspaceActivity({
        workspaceId,
        action: 'RECEIVABLE_PAID',
        entityType: 'receivable',
        entityId: recId,
        summary: `Marked ${updated.partyName} #${updated.invoiceNumber} (${updated.amountFormatted}) as PAID`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      const b = await loadWorkspaceBundle(workspaceId);
      res.json({
        ok: true,
        receivable: updated,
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
    } catch (err) {
      logError('advisor.mark_paid_failed', err, { workspaceId, recId });
      res.status(500).json({
        error: { code: 'MARK_PAID_FAILED', message: 'Could not mark receivable as paid.' },
      });
    }
  });

  router.get('/brain', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const facts = await listWorkspaceBrainFacts(workspaceId);
    res.json({ items: facts });
  });

  router.get('/chats', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const chats = await listWorkspaceChats(workspaceId);
    res.json({
      items: chats.map((c) => ({
        id: c.id,
        title: c.title,
        starred: c.starred,
        summaryNote: c.summaryNote,
        messageCount: c.messages.length,
        updatedAt: c.updatedAt,
      })),
    });
  });

  router.post('/chats', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = createChatSchema.safeParse(req.body ?? {});
    const chat = await createWorkspaceChat(
      workspaceId,
      parsed.success && parsed.data.title ? parsed.data.title : 'New conversation',
    );
    res.status(201).json({ chat });
  });

  router.get('/chats/:id', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const chatId = String(req.params.id ?? '');
    const chat = await getWorkspaceChat(workspaceId, chatId);
    if (!chat) {
      res.status(404).json({ error: { code: 'CHAT_NOT_FOUND', message: 'Chat not found.' } });
      return;
    }
    res.json({ chat });
  });

  router.post('/chats/:id/star', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const chatId = String(req.params.id ?? '');
    const chat = await toggleWorkspaceChatStar(workspaceId, chatId);
    if (!chat) {
      res.status(404).json({ error: { code: 'CHAT_NOT_FOUND', message: 'Chat not found.' } });
      return;
    }
    res.json({ chat });
  });

  router.post('/chats/voice-transcript', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = voiceTranscriptSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_VOICE_TRANSCRIPT',
          message: 'Provide at least 1 spoken user/assistant message to save.',
        },
      });
      return;
    }
    logCall('POST /api/advisor/chats/voice-transcript', {
      workspaceId,
      chatId: parsed.data.chatId ?? null,
      turns: parsed.data.messages.length,
    });
    try {
      const chat = await appendVoiceTranscript({
        workspaceId,
        ...(parsed.data.chatId ? { chatId: parsed.data.chatId } : {}),
        messages: parsed.data.messages,
      });
      res.json({ chat });
    } catch (err) {
      logError('advisor.voice_transcript_save_failed', err, { workspaceId });
      res.status(500).json({
        error: { code: 'VOICE_TRANSCRIPT_SAVE_FAILED', message: 'Could not save voice transcript.' },
      });
    }
  });

  router.post('/brain', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = brainFactSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_BRAIN_FACT', message: 'Provide a memory note (3-400 chars).' },
      });
      return;
    }

    logCall('POST /api/advisor/brain', { workspaceId, category: parsed.data.category });
    try {
      const actor = getActorContext(req);
      const fact = await addWorkspaceBrainFact({
        workspaceId,
        text: parsed.data.text,
        category: parsed.data.category,
      });
      await recordWorkspaceActivity({
        workspaceId,
        action: 'BRAIN_RULE_ADDED',
        entityType: 'brain',
        entityId: fact.id,
        summary: `Saved memory rule (${parsed.data.category}): ${parsed.data.text}`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      const b = await loadWorkspaceBundle(workspaceId);
      res.json({
        ok: true,
        fact,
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
    } catch (err) {
      logError('advisor.brain_add_failed', err, { workspaceId });
      res.status(500).json({
        error: { code: 'BRAIN_SAVE_FAILED', message: 'Could not save fact to Company Brain.' },
      });
    }
  });

  return router;
}
