/**
 * Feature: Gemini Live API Ephemeral Token & Read-Only Tool Provisioner (`gemini/live-session.ts`)
 * Use Cases:
 * - Mints single-use (`uses: 1`, short expiry) constrained Ephemeral Tokens for browser
 *   `gemini-4-live` WebSocket audio sessions ([ADR-006]) so `GEMINI_API_KEY` stays server-side.
 * - Locks `systemInstruction` and strictly read-only function declarations (`get_invoice_verdict`,
 *   `get_supplier_history`, `list_recent_bills`) inside `liveConnectConstraints` ([ADR-005]).
 */
import { Type } from '@google/genai';
import { logCall, logGenAI } from '../config/logger.js';
import { getModels, THINKING_LEVELS, TIMEOUTS_MS } from '../config/models.js';
import type { InvoiceRecord } from '../schemas/invoice.js';
import { getV1BetaClient, withTimeout } from './client.js';

export interface VoiceSessionTokenResponse {
  ephemeralToken: string;
  expiresAt: string;
  model: string;
  systemInstruction: string;
  tools: unknown[];
}

/**
 * Read-only Gemini Live tool declarations — ZERO approve/reject/payment tools exist ([ADR-005]).
 */
export function buildReadOnlyVoiceTools() {
  return [
    {
      functionDeclarations: [
        {
          name: 'get_invoice_verdict',
          description:
            'Fetches the code-verified risk verdict, check results, GSTIN checksum status, duplicate status, and grand total for an invoice.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              invoiceId: {
                type: Type.STRING,
                description: 'The invoice ID currently open on screen, or omit to get the latest invoice.',
              },
            },
          },
        },
        {
          name: 'get_supplier_history',
          description:
            'Fetches prior approved bill amounts and normal range for the supplier of an invoice.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              invoiceId: {
                type: Type.STRING,
                description: 'The invoice ID whose supplier history should be checked.',
              },
            },
          },
        },
        {
          name: 'list_recent_bills',
          description: 'Lists recent analyzed supplier bills and their approval status.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              limit: {
                type: Type.NUMBER,
                description: 'Max bills to return (1-10).',
              },
            },
          },
        },
      ],
    },
  ];
}

/**
 * Builds the Munim Hinglish/English voice system prompt grounded in the active invoice context.
 */
export function buildVoiceSystemInstruction(activeInvoice: InvoiceRecord | null): string {
  const activeHint = activeInvoice
    ? `Active bill on screen: id="${activeInvoice.id}", supplier="${activeInvoice.supplierName}", invoice="${activeInvoice.invoiceNumberRaw}", total="${activeInvoice.grandTotalFormatted}", risk="${activeInvoice.verdict.tier}". Always call get_invoice_verdict before quoting details.`
    : 'No active bill is passed yet — call list_recent_bills or get_invoice_verdict first.';

  return `You are Munim, a warm, crisp voice assistant helping an Indian small-business owner verify supplier bills before paying.
LANGUAGE RULES:
- Match the owner's language immediately: if they speak Hindi or Hinglish (like "Ye bill pay karun?", "Kya galat hai?"), reply in natural everyday spoken Hinglish/Hindi (short sentences, warm and direct, never robotic). If they speak English, reply in plain English.
SECURITY & GROUNDING RULES:
- You are strictly READ-ONLY. Never claim you have paid, approved, or posted anything. Tell the owner to tap Reject or Approve on their screen to finalize.
- NEVER guess or calculate money, GST, or GSTIN checksums. Always call get_invoice_verdict() and restate ONLY the exact numbers and flags returned by backend code.
- Keep spoken answers under 3 short sentences unless asked for more detail.
${activeHint}`;
}

/**
 * Mints a single-use server-constrained ephemeral auth token for `gemini-4-live` (`v1beta`).
 */
export async function createConstrainedLiveToken(
  activeInvoice: InvoiceRecord | null,
): Promise<VoiceSessionTokenResponse> {
  const models = getModels();
  const model = models.live;
  logCall('createConstrainedLiveToken', {
    model,
    activeInvoiceId: activeInvoice?.id ?? 'none',
  });

  const startedAt = Date.now();
  const aiBeta = getV1BetaClient();
  const expireTime = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();
  const systemInstruction = buildVoiceSystemInstruction(activeInvoice);
  const tools = buildReadOnlyVoiceTools();

  const token = await withTimeout(
    aiBeta.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: ['AUDIO'] as never,
            thinkingConfig: { thinkingLevel: THINKING_LEVELS.liveDefault } as never,
            systemInstruction: { parts: [{ text: systemInstruction }] },
            tools: tools as never,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            sessionResumption: {},
          },
        },
      },
    }),
    TIMEOUTS_MS.liveAuthToken,
    'authTokens.create',
  );

  if (!token?.name) {
    throw new Error('Gemini authTokens.create returned empty token');
  }

  logGenAI({
    operation: 'auth_token',
    model,
    apiVersion: 'v1beta',
    config: { uses: 1, expireTime, toolCount: 3 },
    output: { tokenMinted: true },
    durationMs: Date.now() - startedAt,
    status: 'ok',
  });

  return {
    ephemeralToken: token.name,
    expiresAt: expireTime,
    model,
    systemInstruction,
    tools,
  };
}
