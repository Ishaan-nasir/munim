/**
 * Feature: Voice Session Token & Push-to-Talk Fallback Routes (`routes/voice.ts`)
 * Use Cases:
 * - `POST /api/voice/session`: Mints single-use constrained `gemini-4-live` ephemeral tokens
 *   for browser bidirectional Hindi/English voice without leaking `GEMINI_API_KEY` ([ADR-006]).
 * - `POST /api/voice/turn`: Tier-2 grounded voice/chip turn (`gemini-transcribe-1` + verified
 *   verdict reply + `gemini-3.8-flash-lite-tts` WAV) when WSS is unavailable ([ADR-003]).
 */
import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { logCall, logError } from '../config/logger.js';
import { RATE_LIMITS, UPLOAD_LIMITS } from '../config/models.js';
import { createConstrainedLiveToken } from '../gemini/live-session.js';
import { runVoiceFallbackTurn, transcribeVoiceClip } from '../gemini/voice-fallback.js';
import { createRateLimiter, getWorkspaceId } from '../middleware/security.js';
import { getStore } from '../store/index.js';
import {
  getWorkspaceChat,
  getWorkspaceItcDecisions,
  listWorkspaceBrainFacts,
  listWorkspaceChats,
  listWorkspaceGstFilings,
  listWorkspaceReceivables,
} from '../store/workspace-data.js';

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_LIMITS.maxVoiceAudioBytes, files: 1 },
});

const sessionReqSchema = z.object({
  invoiceId: z.string().trim().optional(),
  voiceId: z.string().trim().optional(),
  chatId: z.string().trim().max(80).optional(),
});

/**
 * Builds the Express router for `/api/voice/*`.
 */
export function buildVoiceRouter(): Router {
  const router = Router();
  const sessionLimiter = createRateLimiter('voice.session', RATE_LIMITS.voiceSessionPerMin);
  const turnLimiter = createRateLimiter('voice.turn', RATE_LIMITS.voiceTurnPerMin);

  router.post('/session', sessionLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const parsed = sessionReqSchema.safeParse(req.body ?? {});
    const invoiceId = parsed.success ? parsed.data.invoiceId : undefined;
    const voiceId = parsed.success ? parsed.data.voiceId : undefined;
    const chatId = parsed.success ? parsed.data.chatId : undefined;
    logCall('POST /api/voice/session', {
      workspaceId,
      invoiceId: invoiceId ?? null,
      voiceId: voiceId ?? null,
      chatId: chatId ?? null,
    });

    try {
      const store = getStore();
      const [activeInvoice, existingChat] = await Promise.all([
        invoiceId
          ? store.getInvoice(workspaceId, invoiceId)
          : (await store.listInvoices(workspaceId, 1)).items[0] ?? null,
        chatId ? getWorkspaceChat(workspaceId, chatId) : Promise.resolve(null),
      ]);

      const session = await createConstrainedLiveToken(
        activeInvoice,
        voiceId,
        existingChat?.messages ?? [],
      );

      await store.recordAuditEvent({
        id: `evt_${randomUUID().slice(0, 12)}`,
        workspaceId,
        invoiceId: activeInvoice?.id ?? 'none',
        action: 'VOICE_SESSION_MINTED',
        actor: 'owner',
        metadata: { model: session.model },
        createdAt: new Date().toISOString(),
      });

      res.json({
        ...session,
        activeInvoiceId: activeInvoice?.id ?? null,
        fallbackAvailable: true,
      });
    } catch (err) {
      logError('voice.session_failed', err, { workspaceId });
      res.status(502).json({
        error: {
          code: 'VOICE_SESSION_FAILED',
          message: 'Live voice session unavailable; switching to push-to-talk fallback.',
        },
      });
    }
  });

  router.post('/turn', turnLimiter, audioUpload.single('audio'), async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : undefined;
    const invoiceId = typeof req.body?.invoiceId === 'string' ? req.body.invoiceId : undefined;
    const voiceId = typeof req.body?.voiceId === 'string' ? req.body.voiceId : undefined;
    logCall('POST /api/voice/turn', {
      workspaceId,
      hasAudio: Boolean(req.file),
      hasText: Boolean(text),
      invoiceId: invoiceId ?? null,
      voiceId: voiceId ?? null,
    });

    try {
      const store = getStore();
      const [activeInvoice, recent, receivables, filings, brainFacts, itcDecisions, pastChats] =
        await Promise.all([
          invoiceId ? store.getInvoice(workspaceId, invoiceId) : Promise.resolve(null),
          store.listInvoices(workspaceId, 50),
          listWorkspaceReceivables(workspaceId),
          listWorkspaceGstFilings(workspaceId),
          listWorkspaceBrainFacts(workspaceId),
          getWorkspaceItcDecisions(workspaceId),
          listWorkspaceChats(workspaceId),
        ]);

      const output = await runVoiceFallbackTurn({
        workspaceId,
        text,
        voiceId,
        audioBase64: req.file ? req.file.buffer.toString('base64') : undefined,
        audioMimeType: req.file?.mimetype,
        activeInvoice,
        recentInvoices: recent.items,
        receivables,
        filings,
        brainFacts,
        itcDecisions,
        pastChats,
      });

      res.json(output);
    } catch (err) {
      logError('voice.turn_failed', err, { workspaceId });
      res.status(502).json({
        error: {
          code: 'VOICE_TURN_FAILED',
          message: 'Voice assistant could not answer right now.',
        },
      });
    }
  });

  router.post(
    '/transcribe',
    turnLimiter,
    audioUpload.single('audio'),
    async (req: Request, res: Response) => {
      const workspaceId = getWorkspaceId(req);
      if (!req.file) {
        res.status(400).json({
          error: { code: 'MISSING_AUDIO', message: 'Attach an audio recording to transcribe.' },
        });
        return;
      }
      logCall('POST /api/voice/transcribe', {
        workspaceId,
        bytes: req.file.size,
        mime: req.file.mimetype,
      });
      try {
        const mime = req.file.mimetype || 'audio/webm';
        const transcript = await transcribeVoiceClip(
          req.file.buffer.toString('base64'),
          mime.split(';')[0] || 'audio/webm',
        );
        res.json({ ok: true, transcript });
      } catch (err) {
        logError('voice.transcribe_failed', err, { workspaceId });
        res.status(502).json({
          error: {
            code: 'TRANSCRIBE_FAILED',
            message: 'Could not transcribe audio clip right now.',
          },
        });
      }
    },
  );

  return router;
}
