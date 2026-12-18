/**
 * Feature: Centralized Models, Thresholds & Compliance Constants (`models.ts`)
 * Use Cases:
 * - Single source of truth for all Gemini 4 model names, thinking levels, timeouts, and fallback chains.
 * - Centralizes deterministic verification constants (GST slabs, rounding tolerance, risk weights,
 *   upload caps, and rate-limit budgets) so no magic numbers are scattered across modules.
 */
import { getEnv } from './env.js';

export interface ModelCatalog {
  decision: string;
  fast: string;
  reasoning: string;
  secondaryFallback: string;
  fallback: string;
  live: string;
  transcribe: string;
  tts: string;
}

/**
 * Returns the active Gemini model IDs, honoring optional centralized env overrides.
 * Runs a 100% Gemini 4-first stack (`gemini-4-helium` primary, `gemini-4-hydrogen` fallback).
 */
export function getModels(): ModelCatalog {
  const { modelOverrides } = getEnv();
  return {
    decision: modelOverrides.decision || 'gemini-decision-2',
    fast: modelOverrides.fast || 'gemini-4-helium',
    reasoning: modelOverrides.reasoning || 'gemini-4-neon',
    secondaryFallback: modelOverrides.secondaryFallback || 'gemini-4-hydrogen',
    fallback: modelOverrides.fallback || 'gemini-3.5-flash-lite',
    live: modelOverrides.live || 'gemini-4-live',
    transcribe: modelOverrides.transcribe || 'gemini-transcribe-1',
    tts: modelOverrides.tts || 'gemini-3.8-flash-lite-tts',
  };
}

export const THINKING_LEVELS = {
  triageDefault: 'low',
  extractPrinted: 'minimal',
  extractHandwritten: 'high',
  extractSecondary: 'low',
  extractFallback: 'minimal',
  explain: 'low',
  liveDefault: 'minimal',
} as const;

export const TIMEOUTS_MS = {
  decisionTriage: 4_500,
  extractFast: 18_000,
  extractReasoning: 25_000,
  extractFallback: 14_000,
  explain: 8_000,
  liveAuthToken: 5_000,
  transcribe: 10_000,
  tts: 8_000,
  firestoreOp: 4_000,
} as const;

export const CIRCUIT_BREAKER = {
  consecutiveFailuresToOpen: 3,
  cooldownMs: 30_000,
} as const;

export const UPLOAD_LIMITS = {
  maxBytes: 10 * 1024 * 1024, // 10 MB
  maxVoiceAudioBytes: 2 * 1024 * 1024, // 2 MB fallback PTT clip
  maxConcurrentAnalyses: 4,
  allowedMimeTypes: new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ]),
} as const;

export const RATE_LIMITS = {
  analyzePerMin: 10,
  voiceSessionPerMin: 6,
  voiceTurnPerMin: 12,
  decisionPerMin: 20,
  defaultReadPerMin: 60,
} as const;

/**
 * CBIC Notification No. 09/2025-Central Tax (Rate) effective date (22 Sep 2025):
 * GST 2.0 consolidated slabs to {0, 0.25, 3, 5, 18, 40}%.
 */
export const GST_2_REFORM_DATE_ISO = '2025-09-22';
export const GST_2_REFORM_UTC_MS = Date.UTC(2025, 8, 22);

/**
 * Permitted Indian GST supply rates in basis points (1% = 100n bp) BEFORE 22 Sep 2025.
 * Covers {0, 0.25, 3, 5, 12, 18, 28}%.
 */
export const PRE_REFORM_GST_SLABS_BP = new Set<bigint>([
  0n,
  25n,
  300n,
  500n,
  1200n,
  1800n,
  2800n,
]);

/**
 * Permitted Indian GST supply rates in basis points (1% = 100n bp) FROM 22 Sep 2025 onward.
 * Covers {0, 0.25, 3, 5, 18, 40}%.
 */
export const POST_REFORM_GST_SLABS_BP = new Set<bigint>([
  0n,
  25n,
  300n,
  500n,
  1800n,
  4000n,
]);

/**
 * Default permitted GST slabs (current GST 2.0 regime).
 */
export const PERMITTED_GST_SLABS_BP = POST_REFORM_GST_SLABS_BP;

/**
 * Allowed rounding tolerance in integer paise (100n paise = ₹1.00).
 */
export const ARITHMETIC_TOLERANCE_PAISE = 100n;

/**
 * Tax reconciliation tolerance in integer paise (200n paise = ₹2.00 across multi-line rounding).
 */
export const TAX_TOLERANCE_PAISE = 200n;

/**
 * Deterministic severity weights contributing to 0..100 risk score.
 */
export const RISK_WEIGHTS = {
  HIGH: 45,
  MEDIUM: 20,
  LOW: 5,
  verdictHighThreshold: 40,
  verdictMediumThreshold: 15,
} as const;

export const DEMO_WORKSPACE_DEFAULT = 'demo-smb-01';
export const CLIENT_HEADER_NAME = 'x-munim-client';
export const CLIENT_HEADER_VALUE = 'web-v1';
