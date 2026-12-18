/**
 * Feature: Centralized Gemini SDK Client, Timeouts & Circuit Breaker (`gemini/client.ts`)
 * Use Cases:
 * - Single module allowed to import `@google/genai` ([ADR-002]).
 * - Provides cached `v1` (Interactions) and `v1beta` (Decisions, Live AuthTokens, Transcribe)
 *   clients, strict per-hop timeouts, and per-model circuit breakers against 503 storms.
 */
import { GoogleGenAI } from '@google/genai';
import { getEnv } from '../config/env.js';
import { logCall, logWarn } from '../config/logger.js';
import { CIRCUIT_BREAKER } from '../config/models.js';

let v1Client: GoogleGenAI | null = null;
let v1BetaClient: GoogleGenAI | null = null;

interface BreakerState {
  failures: number;
  openUntil: number;
}

const breakers = new Map<string, BreakerState>();

/**
 * Returns the default `v1` GoogleGenAI client for Interactions API calls.
 */
export function getV1Client(): GoogleGenAI {
  const { geminiApiKey } = getEnv();
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  if (!v1Client) {
    v1Client = new GoogleGenAI({ apiKey: geminiApiKey });
  }
  return v1Client;
}

/**
 * Returns the `v1beta` GoogleGenAI client required for Decisions API, AuthTokens, and Transcribe 1.
 */
export function getV1BetaClient(): GoogleGenAI {
  const { geminiApiKey } = getEnv();
  if (!geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  if (!v1BetaClient) {
    v1BetaClient = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { apiVersion: 'v1beta' },
    });
  }
  return v1BetaClient;
}

/**
 * Wraps an async Gemini call with an explicit deadline timeout ([ADR-002]).
 */
export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Returns true if the circuit breaker for `model` is currently open due to repeated transient failures.
 */
export function isCircuitOpen(model: string): boolean {
  const st = breakers.get(model);
  if (!st) return false;
  if (Date.now() < st.openUntil) return true;
  breakers.delete(model);
  return false;
}

/**
 * Records a successful model call and resets its circuit breaker.
 */
export function recordModelSuccess(model: string): void {
  breakers.delete(model);
}

/**
 * Records a transient model failure and opens the circuit breaker after consecutive threshold hits.
 */
export function recordModelFailure(model: string): void {
  logCall('recordModelFailure', { model });
  const prev = breakers.get(model) ?? { failures: 0, openUntil: 0 };
  const failures = prev.failures + 1;
  if (failures >= CIRCUIT_BREAKER.consecutiveFailuresToOpen) {
    const openUntil = Date.now() + CIRCUIT_BREAKER.cooldownMs;
    breakers.set(model, { failures, openUntil });
    logWarn('gemini.circuit_opened', { model, cooldownMs: CIRCUIT_BREAKER.cooldownMs });
  } else {
    breakers.set(model, { failures, openUntil: 0 });
  }
}

/**
 * Builds the appropriate multimodal content block for `image/*` or `application/pdf`.
 */
export function buildMediaInputBlock(base64Data: string, mimeType: string) {
  if (mimeType === 'application/pdf') {
    return {
      type: 'document' as const,
      data: base64Data,
      mime_type: 'application/pdf' as const,
    };
  }
  return {
    type: 'image' as const,
    data: base64Data,
    mime_type: mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
  };
}
