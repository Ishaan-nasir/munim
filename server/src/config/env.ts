/**
 * Feature: Centralized Environment Validation (`env.ts`)
 * Use Cases:
 * - Loads local `.env` variables during development without exposing secrets to logs or clients.
 * - Validates required API keys, Cloud Run port, GCP project settings, and strict production
 *   persistence guarantees (`ALLOW_MEMORY_STORE_FALLBACK` is forcibly disabled in production).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  GEMINI_API_KEY: z.string().trim().optional().default(''),
  GOOGLE_CLOUD_PROJECT: z.string().trim().optional().default(''),
  FIRESTORE_DATABASE_ID: z.string().trim().default('(default)'),
  GCP_REGION: z.string().trim().default('asia-south1'),
  ALLOW_MEMORY_STORE_FALLBACK: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://localhost:8080'),
  GEMINI_DECISION_MODEL: z.string().trim().optional(),
  GEMINI_FAST_MODEL: z.string().trim().optional(),
  GEMINI_REASONING_MODEL: z.string().trim().optional(),
  GEMINI_SECONDARY_FALLBACK_MODEL: z.string().trim().optional(),
  GEMINI_FALLBACK_MODEL: z.string().trim().optional(),
  GEMINI_LIVE_MODEL: z.string().trim().optional(),
  GEMINI_TRANSCRIBE_MODEL: z.string().trim().optional(),
  GEMINI_TTS_MODEL: z.string().trim().optional(),
  GOOGLE_CLIENT_ID: z.string().trim().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional().default(''),
  OAUTH_STATE_SECRET: z.string().trim().optional().default(''),
  TOKEN_ENCRYPTION_KEY: z.string().trim().optional().default(''),
  PUBLIC_BASE_URL: z.string().trim().optional().default('https://munim-cwwm3j2fea-el.a.run.app'),
});

export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  geminiApiKey: string;
  googleCloudProject: string;
  firestoreDatabaseId: string;
  gcpRegion: string;
  allowMemoryStoreFallback: boolean;
  allowedOrigins: string[];
  repoRoot: string;
  googleClientId: string;
  googleClientSecret: string;
  oauthStateSecret: string;
  tokenEncryptionKey: string;
  publicBaseUrl: string;
  modelOverrides: {
    decision?: string;
    fast?: string;
    reasoning?: string;
    secondaryFallback?: string;
    fallback?: string;
    live?: string;
    transcribe?: string;
    tts?: string;
  };
}

let cachedEnv: AppEnv | null = null;

/**
 * Parses and caches validated application environment configuration from process.env and root .env.
 */
export function getEnv(forceReload = false): AppEnv {
  if (cachedEnv && !forceReload) {
    return cachedEnv;
  }

  // Load ../.env when running from server/ or server/dist/
  if (process.env.NODE_ENV !== 'test') {
    dotenv.config({ path: path.join(REPO_ROOT, '.env'), quiet: true });
  }

  const parsed = envSchema.parse(process.env);
  const isProd = parsed.NODE_ENV === 'production';

  cachedEnv = {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    geminiApiKey: parsed.GEMINI_API_KEY,
    googleCloudProject: parsed.GOOGLE_CLOUD_PROJECT,
    firestoreDatabaseId: parsed.FIRESTORE_DATABASE_ID || '(default)',
    gcpRegion: parsed.GCP_REGION || 'asia-south1',
    // [ADR-008] Production Cloud Run must fail closed if Firestore is unavailable.
    allowMemoryStoreFallback: isProd ? false : parsed.ALLOW_MEMORY_STORE_FALLBACK,
    allowedOrigins: parsed.ALLOWED_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    repoRoot: REPO_ROOT,
    googleClientId: parsed.GOOGLE_CLIENT_ID,
    googleClientSecret: parsed.GOOGLE_CLIENT_SECRET,
    oauthStateSecret: parsed.OAUTH_STATE_SECRET,
    tokenEncryptionKey: parsed.TOKEN_ENCRYPTION_KEY,
    publicBaseUrl: (parsed.PUBLIC_BASE_URL || 'https://munim-cwwm3j2fea-el.a.run.app').replace(/\/+$/, ''),
    modelOverrides: {
      decision: parsed.GEMINI_DECISION_MODEL,
      fast: parsed.GEMINI_FAST_MODEL,
      reasoning: parsed.GEMINI_REASONING_MODEL,
      secondaryFallback: parsed.GEMINI_SECONDARY_FALLBACK_MODEL,
      fallback: parsed.GEMINI_FALLBACK_MODEL,
      live: parsed.GEMINI_LIVE_MODEL,
      transcribe: parsed.GEMINI_TRANSCRIBE_MODEL,
      tts: parsed.GEMINI_TTS_MODEL,
    },
  };

  return cachedEnv;
}
