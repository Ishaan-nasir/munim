/**
 * Feature: Persistent Multi-Document Advisor, Receivables, GSTR-3B ITC & Brain Routes (`routes/advisor.ts`)
 * Use Cases:
 * - `GET /api/advisor/summary`: Unified workspace totals, Payables/Receivables w/ MSME interest,
 *   GSTR-3B Keep/Reverse ITC draft, 13-week Cash Insights, Company Brain & Tree index stats.
 * - `POST /api/advisor/ask`: Structured ledger advisor Q&A with clickable source citations.
 * - `GET /api/advisor/export/purchase-register.csv`: 1-tap CA Purchase Register CSV export.
 * - `POST /api/advisor/gst/itc-decision`, `POST /api/advisor/receivables/:id/*`, `/api/advisor/brain`.
 */
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  askWorkspaceAdvisor,
  buildReminderDraftForReceivable,
  buildWorkspaceFinancialSummary,
  renderPurchaseRegisterCsv,
} from '../advisor/ledger-advisor.js';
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
  question: z.string().trim().min(2).max(500),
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

/**
 * Loads all workspace persistence branches in parallel.
 */
export async function loadWorkspaceBundle(workspaceId: string) {
  const [listed, receivables, filings, brainFacts, itcDecisions, chats, profile] = await Promise.all([
    getStore().listInvoices(workspaceId, 50),
    listWorkspaceReceivables(workspaceId),
    listWorkspaceGstFilings(workspaceId),
    listWorkspaceBrainFacts(workspaceId),
    getWorkspaceItcDecisions(workspaceId),
    listWorkspaceChats(workspaceId),
    getBusinessProfile(workspaceId),
  ]);
  return {
    invoices: listed.items,
    receivables,
    filings,
    brainFacts,
    itcDecisions,
    chats,
    profile,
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
          message: 'Provide a `question` between 2 and 500 characters.',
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
