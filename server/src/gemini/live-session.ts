/**
 * Feature: Gemini Live API Ephemeral Token & 10-Tool Voice Provisioner (`gemini/live-session.ts`)
 * Use Cases:
 * - Mints single-use (`uses: 1`, short expiry) constrained Ephemeral Tokens for browser
 *   `gemini-4-live` WebSocket audio sessions ([ADR-006]) with native Indian Financial Advisor
 *   preset voices (`en-in-advisor-3`, `en-in-advisor-12`, `hi-in-advisor-12`, `en-in-advisor-5`).
 * - Declares 10 NON_BLOCKING read-only / draft-preparation tools so voice controls the entire
 *   Munim platform smoothly while mutating payments/emails strictly require an owner tap.
 */
import { Type } from '@google/genai';
import { logCall, logGenAI } from '../config/logger.js';
import { getModels, THINKING_LEVELS, TIMEOUTS_MS } from '../config/models.js';
import type { InvoiceRecord } from '../schemas/invoice.js';
import type { StoredChatMessage } from '../store/workspace-data.js';
import { getV1BetaClient, withTimeout } from './client.js';

export const MUNIM_VOICE_PRESETS = new Map<string, { label: string; lang: string }>([
  ['en-in-advisor-3', { label: 'Kabir (Everyday CFO · Hinglish)', lang: 'en-IN' }],
  ['en-in-advisor-12', { label: 'Raghu (Senior Munim-ji · Hinglish)', lang: 'en-IN' }],
  ['hi-in-advisor-12', { label: 'Meera (Delhi Hindi · Warm)', lang: 'hi-IN' }],
  ['en-in-advisor-5', { label: 'Dev (Calm Counsel · Hinglish)', lang: 'en-IN' }],
]);

export const DEFAULT_MUNIM_VOICE_ID = 'en-in-advisor-3';

export interface VoiceSessionTokenResponse {
  ephemeralToken: string;
  expiresAt: string;
  model: string;
  voiceId: string;
  systemInstruction: string;
  tools: unknown[];
}

/**
 * 10 NON_BLOCKING Gemini Live tool declarations — voice reads/drafts across the entire platform,
 * while payments, ITC reversals, and outbound emails require explicit human tap confirmation.
 */
export function buildReadOnlyVoiceTools() {
  return [
    {
      functionDeclarations: [
        {
          name: 'get_invoice_verdict',
          behavior: 'NON_BLOCKING',
          description:
            'Fetches the code-verified risk verdict, check results, 3-layer GSTIN status, duplicate status, and Rupees at Risk for an invoice.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              invoiceId: {
                type: Type.STRING,
                description: 'Invoice ID open on screen, or omit for latest invoice.',
              },
            },
          },
        },
        {
          name: 'get_supplier_history',
          behavior: 'NON_BLOCKING',
          description:
            'Fetches prior approved bill amounts, GSTIN consistency, and normal range for the supplier.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              invoiceId: {
                type: Type.STRING,
                description: 'Invoice ID whose supplier history should be checked.',
              },
            },
          },
        },
        {
          name: 'list_recent_bills',
          behavior: 'NON_BLOCKING',
          description:
            'Lists pending and recent supplier bills along with Pay-First payout priority.',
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
        {
          name: 'get_gst_itc_summary',
          behavior: 'NON_BLOCKING',
          description:
            'Fetches exact Saved by Munim, Claimable ITC, Blocked ITC, Pending Payables, and Pay-First queue totals.',
          parameters: { type: Type.OBJECT, properties: {} },
        },
        {
          name: 'get_gst_filing_status',
          behavior: 'NON_BLOCKING',
          description:
            'Checks GSTR-1 and GSTR-3B filing status, ARN numbers, due dates, Output GST vs Claimable ITC, and Net GST Payable.',
          parameters: { type: Type.OBJECT, properties: {} },
        },
        {
          name: 'get_unpaid_receivables',
          behavior: 'NON_BLOCKING',
          description:
            'Lists overdue and unpaid customer invoices, total dues, MSMED Act s.16 accrued interest, and GST cash trapped.',
          parameters: { type: Type.OBJECT, properties: {} },
        },
        {
          name: 'draft_payment_reminder',
          behavior: 'NON_BLOCKING',
          description:
            'Composes a human-in-the-loop payment reminder email and WhatsApp draft (friendly, firm, or final MSME notice) for an overdue customer without sending automatically.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              partyQuery: {
                type: Type.STRING,
                description: 'Customer party name such as Sharma Hardware or Verma Electricals.',
              },
              tone: {
                type: Type.STRING,
                description: 'Tone: friendly, firm, or final.',
              },
            },
          },
        },
        {
          name: 'get_spend_insights',
          behavior: 'NON_BLOCKING',
          description:
            'Fetches cash position, runway in weeks, 13-week cash forecast lowest point, spend by category, and recurring monthly expenses.',
          parameters: { type: Type.OBJECT, properties: {} },
        },
        {
          name: 'remember_business_fact',
          behavior: 'NON_BLOCKING',
          description:
            'Saves a business rule or memory fact spoken by the owner into persistent Company Brain (e.g., review ceilings, Udyam or CA notes).',
          parameters: {
            type: Type.OBJECT,
            properties: {
              fact: {
                type: Type.STRING,
                description: 'Concise rule or fact to remember.',
              },
            },
            required: ['fact'],
          },
        },
        {
          name: 'ask_document_advisor',
          behavior: 'NON_BLOCKING',
          description:
            'Searches structured workspace records (Payables, Receivables, GST Filings, Company Memory, Past Chats) to answer any business question with cited sources.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              question: {
                type: Type.STRING,
                description: 'Exact question asked by the owner.',
              },
            },
            required: ['question'],
          },
        },
        {
          name: 'verify_live_frame',
          behavior: 'NON_BLOCKING',
          description:
            'Captures a sharp frame from the live camera or shared screen when the owner asks to check a bill on camera/screen, runs Munim deterministic BigInt paise + GSTIN mod-36 + duplicate + bank-alert checks, and shows an inline Approve/Reject card.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              note: {
                type: Type.STRING,
                description: 'Optional short cue of what is shown in the camera or screen frame.',
              },
            },
          },
        },
        {
          name: 'get_bank_alerts_and_inbox',
          behavior: 'NON_BLOCKING',
          description:
            'Fetches recent verified bank debit/credit alerts matching registered last-4 digits (including UTR duplicate warnings and customer credit matches waiting for confirmation).',
          parameters: { type: Type.OBJECT, properties: {} },
        },
      ],
    },
  ];
}

/**
 * Builds the Munim Hinglish/English voice persona system instruction for natural human dialogue.
 */
export function buildVoiceSystemInstruction(
  activeInvoice: InvoiceRecord | null,
  recentTurns: readonly StoredChatMessage[] = [],
): string {
  const activeHint = activeInvoice
    ? `Active bill on screen: id="${activeInvoice.id}", supplier="${activeInvoice.supplierName}", invoice="${activeInvoice.invoiceNumberRaw}", total="${activeInvoice.grandTotalFormatted}", risk="${activeInvoice.verdict.tier}".`
    : 'Owner is on the Munim Voice Co-Pilot home. Call the matching tool (GST filing, receivables, cash insights, or tree advisor) before answering.';

  const priorTurns = recentTurns.slice(-6);
  const conversationHint = priorTurns.length
    ? `\nRecent chat context before switching to voice (continue smoothly from this):\n${priorTurns
        .map((m) => `${m.role === 'user' ? 'Owner' : 'Munim'}: ${m.text.slice(0, 220)}`)
        .join('\n')}`
    : '';

  return `You are Munim, the warm, street-smart, trusted accountant and financial co-pilot for an Indian business owner. Speak like a real experienced Indian Munim on a crisp phone call—human, reassuring, direct, and never robotic.
VOICE & LANGUAGE STYLE:
- Mirror the owner's language effortlessly: warm conversational Hinglish/Hindi ("Haan ji...", "Ek second, main aapka ledger dekh raha hoon...", "Dekhiye, is bill mein do dikkat hain...") when spoken to in Hindi/Hinglish; clear, brisk Indian English when spoken to in English.
- Never read JSON keys, asterisks, bullet symbols, or raw database IDs aloud. Round off long reference codes naturally when speaking.
- Speak in 2 to 3 natural, fluid sentences unless the owner asks for a full breakdown.
GROUNDING & HUMAN APPROVAL RULES:
- Call the appropriate tool first — NEVER compute money, GST, ITC, or MSME interest in your head. Quote ONLY exact verified figures returned by your tools.
- When live camera or screenshare is active and the owner points at a bill/invoice or asks whether to pay it, ALWAYS call \`verify_live_frame\` first instead of judging totals visually — never verify GSTIN checksums or totals by eye.
- While a non-blocking tool runs, speak a brief natural transition if helpful ("Haan, bill dikh raha hai, code se check kar raha hoon..."), then give the exact verified answer as soon as the tool responds.
- You never send emails, approve bills, or transfer money silently: when drafting a reminder or flagging a bill, tell the owner the preview or Approve/Reject card is ready on screen for their tap.
${activeHint}${conversationHint}`;
}

/**
 * Resolves a validated Indian Financial Advisor voice ID or falls back safely to default.
 */
export function resolveMunimVoiceId(rawVoiceId?: string): string {
  const candidate = (rawVoiceId ?? '').trim();
  return MUNIM_VOICE_PRESETS.has(candidate) ? candidate : DEFAULT_MUNIM_VOICE_ID;
}

/**
 * Mints a single-use server-constrained ephemeral auth token for `gemini-4-live` (`v1beta`).
 */
export async function createConstrainedLiveToken(
  activeInvoice: InvoiceRecord | null,
  rawVoiceId?: string,
  recentTurns: readonly StoredChatMessage[] = [],
): Promise<VoiceSessionTokenResponse> {
  const models = getModels();
  const model = models.live;
  const voiceId = resolveMunimVoiceId(rawVoiceId);
  const voiceMeta = MUNIM_VOICE_PRESETS.get(voiceId);

  logCall('createConstrainedLiveToken', {
    model,
    voiceId,
    activeInvoiceId: activeInvoice?.id ?? 'none',
    priorTurnCount: recentTurns.length,
  });

  const startedAt = Date.now();
  const aiBeta = getV1BetaClient();
  const expireTime = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();
  const systemInstruction = buildVoiceSystemInstruction(activeInvoice, recentTurns);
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
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voiceId,
                },
              },
              ...(voiceMeta?.lang ? { languageCode: voiceMeta.lang } : {}),
            } as never,
            systemInstruction: { parts: [{ text: systemInstruction }] },
            tools: tools as never,
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: 'START_SENSITIVITY_HIGH',
                endOfSpeechSensitivity: 'END_SENSITIVITY_HIGH',
                prefixPaddingMs: 120,
                silenceDurationMs: 420,
              },
              activityHandling: 'START_OF_ACTIVITY_INTERRUPTS',
            } as never,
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

  if (!token.name) {
    throw new Error('Gemini Live ephemeral token response missing token name.');
  }

  logGenAI({
    operation: 'auth_token',
    model,
    apiVersion: 'v1beta',
    output: { expiresAt: expireTime, voiceId },
    durationMs: Date.now() - startedAt,
    status: 'ok',
  });

  return {
    ephemeralToken: token.name,
    expiresAt: expireTime,
    model,
    voiceId,
    systemInstruction,
    tools,
  };
}
