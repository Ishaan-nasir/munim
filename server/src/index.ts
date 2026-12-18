/**
 * Feature: Munim HTTP Server Entrypoint (`index.ts`)
 * Use Cases:
 * - Initializes validated environment & store, optionally seeds baseline demo data if empty,
 *   and starts the Cloud Run / local HTTP server on `PORT`.
 */
import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { logCall, logError } from './config/logger.js';
import { DEMO_WORKSPACE_DEFAULT } from './config/models.js';
import { getStore } from './store/index.js';

/**
 * Boots Munim server and listens on configured Cloud Run port.
 */
async function main(): Promise<void> {
  const env = getEnv();
  const store = getStore();
  logCall('server.boot', {
    nodeEnv: env.nodeEnv,
    port: env.port,
    storeMode: store.mode,
    gcpProject: env.googleCloudProject || '(unset)',
  });

  // Ensure demo workspace has baseline paid invoices so duplicate & outlier checks work immediately
  try {
    await store.seedDemoBaseline(DEMO_WORKSPACE_DEFAULT, false);
  } catch (err) {
    logError('server.baseline_seed_warning', err);
  }

  const app = createApp();
  app.listen(env.port, '0.0.0.0', () => {
    logCall('server.listening', { url: `http://0.0.0.0:${env.port}` });
  });
}

main().catch((err) => {
  logError('server.fatal_boot_error', err);
  process.exit(1);
});
