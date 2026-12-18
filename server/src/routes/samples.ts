/**
 * Feature: Synthetic Demo Sample Catalog & Seeding Routes (`routes/samples.ts`)
 * Use Cases:
 * - `GET /api/samples`: Lists curated synthetic Indian GST / trap bills from `samples/manifest.json`.
 * - `GET /api/samples/:id/file`: Serves sample PDFs cleanly with `X-Content-Type-Options: nosniff` for inline preview.
 * - `POST /api/samples/seed`: Resets or seeds baseline paid supplier history (including 14 Dec
 *   `INV-2026-0418`) in Firestore so the 60-second duplicate demo works cleanly for every judge.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { getEnv } from '../config/env.js';
import { logCall, logError } from '../config/logger.js';
import { RATE_LIMITS } from '../config/models.js';
import { createRateLimiter, getWorkspaceId } from '../middleware/security.js';
import { getStore } from '../store/index.js';
import { resetWorkspaceBusinessData } from '../store/workspace-data.js';

/**
 * Builds the Express router for `/api/samples/*`.
 */
export function buildSamplesRouter(): Router {
  const router = Router();
  const readLimiter = createRateLimiter('samples.read', RATE_LIMITS.defaultReadPerMin);
  const seedLimiter = createRateLimiter('samples.seed', RATE_LIMITS.decisionPerMin);

  router.get('/', readLimiter, (_req: Request, res: Response) => {
    const { repoRoot } = getEnv();
    const manifestPath = path.join(repoRoot, 'samples', 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      res.json({ samples: [] });
      return;
    }
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      samples: Array<Record<string, unknown>>;
    };
    res.json({
      samples: (raw.samples ?? []).map((s) => ({
        ...s,
        previewUrl: `/api/samples/${String(s.id)}/file`,
      })),
    });
  });

  router.get('/:id/file', readLimiter, (req: Request, res: Response) => {
    const sampleId = String(req.params.id ?? '');
    if (!/^[a-zA-Z0-9_-]+$/.test(sampleId)) {
      res.status(400).json({ error: { code: 'INVALID_SAMPLE_ID', message: 'Invalid sample id.' } });
      return;
    }
    const { repoRoot } = getEnv();
    const filePath = path.join(repoRoot, 'samples', `${sampleId}.pdf`);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Sample file not found.' } });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${sampleId}.pdf"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath);
  });

  router.post('/seed', seedLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const reset = req.body?.reset === true;
    logCall('POST /api/samples/seed', { workspaceId, reset });
    try {
      const result = await getStore().seedDemoBaseline(workspaceId, reset);
      if (reset) {
        await resetWorkspaceBusinessData(workspaceId);
      }
      res.json({ ok: true, workspaceId, reset, ...result });
    } catch (err) {
      logError('samples.seed_failed', err, { workspaceId });
      res.status(503).json({
        error: { code: 'SEED_FAILED', message: 'Could not seed demo baseline in store.' },
      });
    }
  });

  return router;
}
