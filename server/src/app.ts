/**
 * Feature: Express Application Factory (`app.ts`)
 * Use Cases:
 * - Wires security middleware (Helmet, CORS, anti-CSRF client header), health endpoint,
 *   API routers (`/api/invoices`, `/api/voice`, `/api/samples`), static React SPA serving,
 *   and production-safe error masking.
 */
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { getEnv } from './config/env.js';
import { logError } from './config/logger.js';
import { getModels } from './config/models.js';
import {
  attachAuthSession,
  buildCorsMiddleware,
  buildHelmetMiddleware,
  requireAuthenticatedWorkspace,
  requireClientHeaderOnBrowserPost,
} from './middleware/security.js';
import { buildActivityRouter } from './routes/activity.js';
import { buildAdvisorRouter } from './routes/advisor.js';
import { buildAuthRouter } from './routes/auth.js';
import { buildGmailRouter } from './routes/gmail.js';
import { buildIngestRouter } from './routes/ingest.js';
import { buildInvoicesRouter } from './routes/invoices.js';
import { buildSamplesRouter } from './routes/samples.js';
import { buildSettingsRouter } from './routes/settings.js';
import { buildVoiceRouter } from './routes/voice.js';
import { getStore } from './store/index.js';

/**
 * Constructs and configures the Express app without binding to a network port (test-friendly).
 */
export function createApp() {
  const app = express();
  const env = getEnv();

  app.set('trust proxy', 1);
  app.use(buildHelmetMiddleware());
  app.use(buildCorsMiddleware());
  app.use(express.json({ limit: '1mb' }));
  app.use(attachAuthSession);
  app.use(requireClientHeaderOnBrowserPost);

  app.get('/api/health', async (_req: Request, res: Response) => {
    const storeHealth = await getStore().healthCheck();
    res.status(storeHealth.ok ? 200 : 503).json({
      ok: storeHealth.ok,
      service: 'munim',
      storeMode: storeHealth.mode,
      storeDetail: storeHealth.detail,
      models: getModels(),
      geminiConfigured: Boolean(env.geminiApiKey && !env.geminiApiKey.includes('your_gemini')),
      version: '0.1.0',
    });
  });

  app.use('/api/auth', buildAuthRouter());
  app.use('/api/samples', buildSamplesRouter());
  app.use('/api/invoices', requireAuthenticatedWorkspace, buildInvoicesRouter());
  app.use('/api/ingest', requireAuthenticatedWorkspace, buildIngestRouter());
  app.use('/api/voice', requireAuthenticatedWorkspace, buildVoiceRouter());
  app.use('/api/advisor', requireAuthenticatedWorkspace, buildAdvisorRouter());
  app.use('/api/settings', requireAuthenticatedWorkspace, buildSettingsRouter());
  app.use('/api/activity', requireAuthenticatedWorkspace, buildActivityRouter());
  app.use('/api/integrations/gmail', buildGmailRouter());

  // Serve built React/Vite SPA on the same origin in Cloud Run / built local runs
  const webDistDir = path.join(env.repoRoot, 'web', 'dist');
  if (fs.existsSync(webDistDir)) {
    app.use(express.static(webDistDir));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'File exceeds 10 MB upload cap.'
          : `Upload error: ${err.message}`;
      res.status(400).json({ error: { code: 'UPLOAD_REJECTED', message } });
      return;
    }
    logError('http.unhandled_error', err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: env.nodeEnv === 'production' ? 'Something went wrong.' : (err instanceof Error ? err.message : 'Internal error'),
      },
    });
  });

  return app;
}
