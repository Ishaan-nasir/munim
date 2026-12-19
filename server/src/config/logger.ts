/**
 * Feature: Structured Redacted Logger (`logger.ts`)
 * Use Cases:
 * - Info-logs all function calls (with parameters) and all GenAI API calls (model, prompt, config,
 *   and outputs) per hackathon engineering guidelines.
 * - Automatically strips inline base64/binary payloads and redacts secret/token/key fields so
 *   sensitive credentials or large media blobs never hit stdout or Cloud Logging.
 */
import { randomUUID } from 'node:crypto';

const REDACT_KEY_RE = /api[-_]?key|token|secret|password|authorization|credential|cookie/i;
const MAX_STRING_LEN = 320;

export interface GenAILogEntry {
  operation:
    | 'triage'
    | 'extract'
    | 'explain'
    | 'auth_token'
    | 'transcribe'
    | 'tts'
    | 'voice_reply'
    | 'advisor'
    | 'gstin_registry';
  model: string;
  apiVersion: 'v1' | 'v1beta';
  prompt?: unknown;
  config?: unknown;
  output?: unknown;
  durationMs: number;
  status: 'ok' | 'fallback' | 'error';
  errorMessage?: string;
}

/**
 * Recursively sanitizes objects for safe logging: redacts sensitive keys and strips inline base64 blobs.
 */
export function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[max-depth]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return `${value.toString()}n`;
  if (typeof value === 'number' || typeof value === 'boolean') return value;

  if (typeof value === 'string') {
    if (value.startsWith('data:') && value.includes('base64,')) {
      return `[stripped-data-url len=${value.length}]`;
    }
    if (value.length > MAX_STRING_LEN && /^[A-Za-z0-9+/=\s]+$/.test(value.slice(0, 120))) {
      return `[stripped-base64 len=${value.length}]`;
    }
    if (value.length > MAX_STRING_LEN) {
      return `${value.slice(0, MAX_STRING_LEN)}…[truncated len=${value.length}]`;
    }
    return value;
  }

  if (Buffer.isBuffer(value)) {
    return `[Buffer bytes=${value.length}]`;
  }

  if (Array.isArray(value)) {
    if (value.length > 25) {
      return [...value.slice(0, 25).map((v) => sanitizeForLog(v, depth + 1)), `…(+${value.length - 25} items)`];
    }
    return value.map((v) => sanitizeForLog(v, depth + 1));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACT_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else if (k === 'data' && typeof v === 'string' && v.length > 80) {
        out[k] = `[stripped-inline-data len=${v.length}]`;
      } else {
        out[k] = sanitizeForLog(v, depth + 1);
      }
    }
    return out;
  }

  return String(value);
}

/**
 * Emits one structured JSON log line to stdout/stderr.
 */
function emit(level: 'INFO' | 'WARN' | 'ERROR', event: string, payload?: unknown): void {
  if (process.env.NODE_ENV === 'test' && process.env.VERBOSE_TEST_LOGS !== '1') {
    return;
  }
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...(payload !== undefined ? { data: sanitizeForLog(payload) } : {}),
  });
  if (level === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }
}

/**
 * Generates a short correlation ID for HTTP request and pipeline tracing.
 */
export function newCorrelationId(): string {
  return randomUUID().slice(0, 12);
}

/**
 * Info-logs a function invocation with sanitized parameters.
 */
export function logCall(fnName: string, params?: Record<string, unknown>): void {
  emit('INFO', `fn.${fnName}`, params ?? {});
}

/**
 * Info-logs a Gemini API call with model, prompt, config, and sanitized output (stripping inline data).
 */
export function logGenAI(entry: GenAILogEntry): void {
  emit(entry.status === 'error' ? 'ERROR' : entry.status === 'fallback' ? 'WARN' : 'INFO', `genai.${entry.operation}`, entry);
}

/**
 * Logs a warning event with structured metadata.
 */
export function logWarn(event: string, data?: Record<string, unknown>): void {
  emit('WARN', event, data);
}

/**
 * Logs an error event without leaking raw secrets.
 */
export function logError(event: string, err: unknown, data?: Record<string, unknown>): void {
  const message = err instanceof Error ? err.message : String(err);
  emit('ERROR', event, { message, ...data });
}
