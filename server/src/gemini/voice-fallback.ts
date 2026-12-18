/**
 * Feature: Push-to-Talk & Chip Voice Turn Fallback (`gemini/voice-fallback.ts`)
 * Use Cases:
 * - [ADR-003] Automatic Tier-2 voice path when `gemini-4-live` WebSockets are unavailable or for
 *   text/voice chip actions inside the Agent view.
 * - Routes seamlessly across all 10 capabilities (Payables verdict, GST filings & ITC, Unpaid
 *   receivables, 3-tone payment reminder drafts, Cash/Spend Insights, Company Brain, and 5-branch
 *   Vectorless Tree recall), with Indian TTS voice synthesis.
 */
import {
  type AdvisorCitation,
  type AdvisorFigure,
  askWorkspaceAdvisor,
  type PaymentReminderDraft,
} from '../advisor/ledger-advisor.js';
import { verifyExplanationNumerals } from '../checks/numeral-guard.js';
import { logCall, logGenAI } from '../config/logger.js';
import { getModels, THINKING_LEVELS, TIMEOUTS_MS } from '../config/models.js';
import type { InvoiceRecord } from '../schemas/invoice.js';
import type {
  BrainFact,
  ChatSessionRecord,
  GstFilingRecord,
  ItcDecision,
  ReceivableRecord,
} from '../store/workspace-data.js';
import { getV1BetaClient, getV1Client, withTimeout } from './client.js';

export interface VoiceFallbackTurnInput {
  workspaceId?: string;
  text?: string;
  voiceId?: string;
  audioBase64?: string;
  audioMimeType?: string;
  activeInvoice: InvoiceRecord | null;
  recentInvoices: readonly InvoiceRecord[];
  receivables?: readonly ReceivableRecord[];
  filings?: readonly GstFilingRecord[];
  brainFacts?: readonly BrainFact[];
  itcDecisions?: Record<string, ItcDecision>;
  pastChats?: readonly ChatSessionRecord[];
}

export interface VoiceFallbackTurnOutput {
  transcript: string;
  replyText: string;
  replyAudioBase64?: string;
  replyAudioMimeType?: string;
  source: 'gemini_grounded' | 'deterministic_fallback';
  toolCalled: string;
  citations?: AdvisorCitation[];
  figures?: AdvisorFigure[];
  askNext?: string[];
  reminderDraft?: PaymentReminderDraft;
}

/**
 * Transcribes short push-to-talk audio clips using `gemini-transcribe-1` (`v1beta`).
 */
async function transcribeVoiceClip(base64Audio: string, mimeType: string): Promise<string> {
  const models = getModels();
  const startedAt = Date.now();
  const aiBeta = getV1BetaClient();

  const interaction = await withTimeout(
    aiBeta.interactions.create({
      model: models.transcribe,
      input: [
        {
          type: 'audio',
          data: base64Audio,
          mime_type: mimeType as 'audio/wav' | 'audio/mp3' | 'audio/webm' | 'audio/ogg',
        },
      ],
      generation_config: {
        transcription_config: {
          mode: 'smart',
          custom_vocabulary: [
            'Munim',
            'GSTIN',
            'GSTR',
            'CGST',
            'SGST',
            'IGST',
            'kacha',
            'karun',
            'MSME',
            'reminder',
          ],
        },
      },
      store: false,
    }),
    TIMEOUTS_MS.transcribe,
    'transcribe.create',
  );

  const transcript = (interaction.output_text ?? '').trim();
  logGenAI({
    operation: 'transcribe',
    model: models.transcribe,
    apiVersion: 'v1beta',
    output: { transcript },
    durationMs: Date.now() - startedAt,
    status: 'ok',
  });
  return transcript;
}

/**
 * Synthesizes crisp natural spoken WAV audio using `gemini-3.8-flash-lite-tts` with Indian accent.
 */
async function synthesizeSpeechWav(
  text: string,
  voiceId?: string,
): Promise<{ data: string; mimeType: string } | null> {
  const models = getModels();
  const startedAt = Date.now();
  const ai = getV1Client();
  const lang = voiceId?.startsWith('hi-') ? 'hi-IN' : 'en-IN';

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: models.tts,
        input: text,
        stream: false,
        response_modalities: ['audio'],
        generation_config: {
          speech_config: [
            {
              voice: 'Kore',
              language: lang,
            },
          ],
        },
        response_format: {
          type: 'audio',
          mime_type: 'audio/wav',
        },
        store: false,
      }),
      TIMEOUTS_MS.tts,
      'tts.create',
    );

    if ('output_audio' in interaction && interaction.output_audio?.data) {
      logGenAI({
        operation: 'tts',
        model: models.tts,
        apiVersion: 'v1',
        output: { bytes: interaction.output_audio.data.length, lang },
        durationMs: Date.now() - startedAt,
        status: 'ok',
      });
      return {
        data: interaction.output_audio.data,
        mimeType: interaction.output_audio.mime_type || 'audio/wav',
      };
    }
  } catch (err) {
    logGenAI({
      operation: 'tts',
      model: models.tts,
      apiVersion: 'v1',
      durationMs: Date.now() - startedAt,
      status: 'fallback',
      errorMessage: err instanceof Error ? err.message : String(err),
    });
  }
  return null;
}

/**
 * Executes one grounded voice/chip Q&A turn without requiring a live WebSocket.
 */
export async function runVoiceFallbackTurn(
  input: VoiceFallbackTurnInput,
): Promise<VoiceFallbackTurnOutput> {
  const models = getModels();
  logCall('runVoiceFallbackTurn', {
    hasAudio: Boolean(input.audioBase64),
    hasText: Boolean(input.text),
    invoiceId: input.activeInvoice?.id ?? 'none',
    voiceId: input.voiceId ?? 'default',
  });

  let transcript = (input.text ?? '').trim();
  if (!transcript && input.audioBase64 && input.audioMimeType) {
    try {
      transcript = await transcribeVoiceClip(input.audioBase64, input.audioMimeType);
    } catch {
      transcript = 'Ye bill pay karun?';
    }
  }
  if (!transcript) {
    transcript = 'Ye bill pay karun?';
  }

  const target = input.activeInvoice ?? input.recentInvoices[0] ?? null;
  const qLower = transcript.toLowerCase();
  const isSpecificActiveBillQuestion =
    Boolean(target) &&
    /\b(ye bill|this bill|pay karun|kya galat|flag|check|duplicate|gstin)\b/i.test(qLower) &&
    !/\b(gst filed|gstr|unpaid|overdue|hasn't paid|reminder|mail|spend|forecast|runway|remember|yaad|pichli chat|all bills|sab)\b/i.test(
      qLower,
    );

  if (!target || !isSpecificActiveBillQuestion) {
    const advisorRes = await askWorkspaceAdvisor({
      question: transcript,
      workspaceId: input.workspaceId,
      invoices: input.recentInvoices,
      receivables: input.receivables,
      filings: input.filings,
      brainFacts: input.brainFacts,
      itcDecisions: input.itcDecisions,
      pastChats: input.pastChats,
      ...(target ? { activeInvoiceId: target.id } : {}),
    });
    const audio = await synthesizeSpeechWav(advisorRes.answer, input.voiceId);
    return {
      transcript,
      replyText: advisorRes.answer,
      ...(audio ? { replyAudioBase64: audio.data, replyAudioMimeType: audio.mimeType } : {}),
      source: advisorRes.source,
      toolCalled: advisorRes.toolUsed,
      citations: advisorRes.citations,
      figures: advisorRes.figures,
      askNext: advisorRes.askNext,
      ...(advisorRes.reminderDraft ? { reminderDraft: advisorRes.reminderDraft } : {}),
    };
  }

  const allowedCorpus = [
    target.grandTotalFormatted,
    target.invoiceNumberRaw,
    target.extracted.subtotalTaxableValue,
    target.extracted.grandTotal,
    ...target.checks.map((c) => c.detail),
    target.explanation.hi,
    target.explanation.en,
  ];

  const verifiedFacts = JSON.stringify({
    invoiceId: target.id,
    supplierName: target.supplierName,
    supplierGstin: target.supplierGstin,
    invoiceNumber: target.invoiceNumberRaw,
    grandTotal: target.grandTotalFormatted,
    riskVerdict: target.verdict.tier,
    status: target.status,
    exposure: target.exposure,
    checks: target.checks.map((c) => ({ check: c.check, pass: c.pass, severity: c.severity, detail: c.detail })),
  });

  let replyText = target.explanation.hi;
  let source: VoiceFallbackTurnOutput['source'] = 'deterministic_fallback';

  const startedAt = Date.now();
  try {
    const ai = getV1Client();
    const res = await withTimeout(
      ai.interactions.create({
        model: models.fast,
        system_instruction: `You are Munim, warm human Indian SMB voice assistant.
Answer naturally in the same language (conversational Hinglish if Hindi/Hinglish, clear Indian English if English).
Strictly restate ONLY exact verified numbers and flags from the JSON below. Never compute new numbers. Keep reply <= 2 fluid spoken sentences.`,
        input: `Owner asked: "${transcript}"\n\nVerified backend verdict JSON:\n${verifiedFacts}`,
        generation_config: {
          thinking_level: THINKING_LEVELS.explain,
          temperature: 0.2,
          max_output_tokens: 300,
        },
        store: false,
      }),
      TIMEOUTS_MS.explain,
      'voice_reply.create',
    );
    const candidate = (res.output_text ?? '').trim();
    if (candidate && verifyExplanationNumerals(candidate, allowedCorpus).ok) {
      replyText = candidate;
      source = 'gemini_grounded';
      logGenAI({
        operation: 'voice_reply',
        model: models.fast,
        apiVersion: 'v1',
        prompt: transcript,
        output: { replyText },
        durationMs: Date.now() - startedAt,
        status: 'ok',
      });
    }
  } catch (err) {
    logGenAI({
      operation: 'voice_reply',
      model: models.fast,
      apiVersion: 'v1',
      durationMs: Date.now() - startedAt,
      status: 'fallback',
      errorMessage: err instanceof Error ? err.message : String(err),
    });
  }

  const audio = await synthesizeSpeechWav(replyText, input.voiceId);

  return {
    transcript,
    replyText,
    ...(audio ? { replyAudioBase64: audio.data, replyAudioMimeType: audio.mimeType } : {}),
    source,
    toolCalled: 'get_invoice_verdict',
    askNext: ['Is my Nov GST filed?', 'Who hasn\'t paid their bills yet?', 'Show Pay-First priority'],
  };
}
