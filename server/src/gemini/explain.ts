/**
 * Feature: Grounded Bilingual Explanation Generator + NumeralGuard (`gemini/explain.ts`)
 * Use Cases:
 * - Converts pure-code CheckResult JSON and RiskVerdict into crisp, trusted Hinglish (`hi`) and
 *   English (`en`) summaries using `gemini-4-hydrogen`.
 * - Mechanically enforces [ADR-004] via `verifyExplanationNumerals()` (with 1 self-correction retry).
 * - [ADR-003] Falls back instantaneously to `renderDeterministicExplanation()` if Gemini fails or
 *   leaks unverified numerals.
 */
import { z } from 'zod';
import { renderDeterministicExplanation } from '../checks/deterministic-explain.js';
import { verifyExplanationNumerals } from '../checks/numeral-guard.js';
import { logCall, logGenAI } from '../config/logger.js';
import { getModels, THINKING_LEVELS, TIMEOUTS_MS } from '../config/models.js';
import type {
  CheckResult,
  DocumentFamily,
  ExplanationPayload,
  ExtractedInvoice,
  RiskVerdict,
} from '../schemas/invoice.js';
import {
  getV1Client,
  isCircuitOpen,
  recordModelFailure,
  recordModelSuccess,
  withTimeout,
} from './client.js';

const bilingualSchema = z.object({
  hi: z.string().trim().min(5),
  en: z.string().trim().min(5),
});

const EXPLAIN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    hi: {
      type: 'string',
      description: 'Natural conversational Roman Hinglish explanation (2-3 sentences max) for an Indian shop owner.',
    },
    en: {
      type: 'string',
      description: 'Crisp plain-English explanation (2-3 sentences max).',
    },
  },
  required: ['hi', 'en'],
} as const;

const EXPLAIN_SYSTEM_INSTRUCTION = `You are Munim, a trusted financial assistant for Indian small business owners.
HARD RULES:
1. You ONLY narrate the verified backend JSON facts provided to you.
2. NEVER invent, estimate, or compute any number, date, percentage, or rupee figure not explicitly present in the verified JSON.
3. For Hinglish ("hi"), write warm, direct, spoken Roman Hinglish (like "Rukiye, abhi pay mat kijiye — GSTIN galat hai..."), NOT robotic textbook Hindi.
4. Keep both explanations concise (under 45 words each) and clearly state whether the owner should hold payment or review.`;

/**
 * Produces a verified Hinglish + English explanation with `numeralGuard` and deterministic fallback.
 */
export async function generateGroundedExplanation(
  extracted: ExtractedInvoice,
  docFamily: DocumentFamily,
  grandTotalFormatted: string,
  checks: readonly CheckResult[],
  verdict: RiskVerdict,
): Promise<ExplanationPayload> {
  const models = getModels();
  logCall('generateGroundedExplanation', {
    invoiceNumber: extracted.invoiceNumber,
    tier: verdict.tier,
    model: models.fast,
  });

  const allowedCorpus = [
    grandTotalFormatted,
    extracted.invoiceNumber,
    extracted.subtotalTaxableValue,
    extracted.grandTotal,
    extracted.taxTotal ?? '',
    extracted.cgstAmount ?? '',
    extracted.sgstAmount ?? '',
    extracted.igstAmount ?? '',
    extracted.gstRatePct ?? '',
    ...checks.map((c) => c.detail),
  ];

  const verifiedFactsPayload = JSON.stringify({
    supplierName: extracted.supplierName,
    supplierGstin: extracted.supplierGstin || '',
    invoiceNumber: extracted.invoiceNumber,
    docFamily,
    grandTotal: grandTotalFormatted,
    verdict: verdict.tier,
    checks: checks.map((c) => ({
      check: c.check,
      pass: c.pass,
      severity: c.severity,
      detail: c.detail,
    })),
  });

  const ai = getV1Client();
  const candidateModels = [models.fast, models.secondaryFallback];

  for (const model of candidateModels) {
    if (isCircuitOpen(model)) continue;

    let extraCorrection = '';
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const startedAt = Date.now();
      const prompt = `Verified backend check results:\n${verifiedFactsPayload}${extraCorrection}`;
      try {
        const interaction = await withTimeout(
          ai.interactions.create({
            model,
            system_instruction: EXPLAIN_SYSTEM_INSTRUCTION,
            input: prompt,
            generation_config: {
              thinking_level: THINKING_LEVELS.explain,
              temperature: 0.2,
              max_output_tokens: 1500,
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: EXPLAIN_JSON_SCHEMA as unknown as Record<string, unknown>,
            },
            store: false,
          }),
          TIMEOUTS_MS.explain,
          'explain.create',
        );

        const rawText = interaction.output_text?.trim() ?? '';
        const parsed = bilingualSchema.parse(JSON.parse(rawText));

        const hiGuard = verifyExplanationNumerals(parsed.hi, allowedCorpus);
        const enGuard = verifyExplanationNumerals(parsed.en, allowedCorpus);

        if (hiGuard.ok && enGuard.ok) {
          recordModelSuccess(model);
          logGenAI({
            operation: 'explain',
            model,
            apiVersion: 'v1',
            prompt: `attempt=${attempt}`,
            output: parsed,
            durationMs: Date.now() - startedAt,
            status: 'ok',
          });
          return {
            hi: parsed.hi,
            en: parsed.en,
            source: 'llm_verified',
            numeralGuardOk: true,
          };
        }

        const offenders = [...hiGuard.offendingTokens, ...enGuard.offendingTokens];
        logGenAI({
          operation: 'explain',
          model,
          apiVersion: 'v1',
          output: { offenders },
          durationMs: Date.now() - startedAt,
          status: 'fallback',
          errorMessage: `NumeralGuard rejected unverified tokens: ${offenders.join(', ')}`,
        });
        extraCorrection = `\nCORRECTION: Remove unverified numbers [${offenders.join(', ')}] and ONLY cite numbers present in the JSON above.`;
      } catch (err) {
        recordModelFailure(model);
        logGenAI({
          operation: 'explain',
          model,
          apiVersion: 'v1',
          durationMs: Date.now() - startedAt,
          status: 'fallback',
          errorMessage: err instanceof Error ? err.message : String(err),
        });
        break;
      }
    }
  }

  return renderDeterministicExplanation(
    extracted,
    docFamily,
    grandTotalFormatted,
    checks,
    verdict,
  );
}
