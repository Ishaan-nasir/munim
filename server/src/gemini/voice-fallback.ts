/**
 * Feature: Push-to-Talk & Chip Voice Turn Fallback (`gemini/voice-fallback.ts`)
 * Use Cases:
 * - [ADR-003] Automatic Tier-2 voice path when `gemini-4-live` WebSockets are blocked by a
 *   corporate/venue firewall or microphone permissions are unavailable.
 * - Optional audio input is transcribed via `gemini-transcribe-1` (`v1beta`).
 * - Answer is generated strictly from verified backend verdict JSON via `gemini-4-hydrogen` +
 *   `numeralGuard` (falling back to pure-code explanation on failure).
 * - Optional spoken audio is synthesized via `gemini-3.8-flash-lite-tts` (`audio/wav`).
 */
import { verifyExplanationNumerals } from '../checks/numeral-guard.js';
import { logCall, logGenAI } from '../config/logger.js';
import { getModels, THINKING_LEVELS, TIMEOUTS_MS } from '../config/models.js';
import type { InvoiceRecord } from '../schemas/invoice.js';
import { getV1BetaClient, getV1Client, withTimeout } from './client.js';

export interface VoiceFallbackTurnInput {
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  activeInvoice: InvoiceRecord | null;
  recentInvoices: readonly InvoiceRecord[];
}

export interface VoiceFallbackTurnOutput {
  transcript: string;
  replyText: string;
  replyAudioBase64?: string;
  replyAudioMimeType?: string;
  source: 'gemini_grounded' | 'deterministic_fallback';
  toolCalled: string;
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
          custom_vocabulary: ['Munim', 'GSTIN', 'CGST', 'SGST', 'IGST', 'kacha', 'karun'],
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
 * Synthesizes concise spoken WAV audio using `gemini-3.8-flash-lite-tts`.
 */
async function synthesizeSpeechWav(text: string): Promise<{ data: string; mimeType: string } | null> {
  const models = getModels();
  const startedAt = Date.now();
  const ai = getV1Client();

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
              language: 'en-IN',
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
        output: { bytes: interaction.output_audio.data.length },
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
 * Executes one verified voice/chip Q&A turn without requiring a live WebSocket.
 */
export async function runVoiceFallbackTurn(
  input: VoiceFallbackTurnInput,
): Promise<VoiceFallbackTurnOutput> {
  const models = getModels();
  logCall('runVoiceFallbackTurn', {
    hasAudio: Boolean(input.audioBase64),
    hasText: Boolean(input.text),
    invoiceId: input.activeInvoice?.id ?? 'none',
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
  if (!target) {
    return {
      transcript,
      replyText: 'Abhi koi bill upload nahi hua hai. Pehle ek supplier bill upload ya demo bill select kijiye.',
      source: 'deterministic_fallback',
      toolCalled: 'list_recent_bills',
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
        system_instruction: `You are Munim, voice assistant for Indian SMB owners.
Answer the owner's question in the same language they used (Hinglish/Hindi if Hindi/Hinglish, English if English).
Strictly restate ONLY facts and numbers from the verified JSON below. Never compute new numbers. Keep reply <= 2 crisp sentences.`,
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

  const audio = await synthesizeSpeechWav(replyText);

  return {
    transcript,
    replyText,
    ...(audio ? { replyAudioBase64: audio.data, replyAudioMimeType: audio.mimeType } : {}),
    source,
    toolCalled: 'get_invoice_verdict',
  };
}
