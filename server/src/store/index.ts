/**
 * Feature: Store Factory & Fail-Closed Production Guard (`store/index.ts`)
 * Use Cases:
 * - Instantiates `FirestoreInvoiceStore` when `GOOGLE_CLOUD_PROJECT` is configured.
 * - Fails closed in production if Firestore is not configured ([ADR-008]); permits local
 *   `.data/dev-store.json` only during local development or isolated unit tests.
 */
import path from 'node:path';
import { getEnv } from '../config/env.js';
import { logCall, logWarn } from '../config/logger.js';
import { FirestoreInvoiceStore } from './firestore-store.js';
import { MemoryFileInvoiceStore } from './memory-file-store.js';
import type { InvoiceStore } from './types.js';

let singletonStore: InvoiceStore | null = null;

/**
 * Returns the active singleton `InvoiceStore`, respecting [ADR-008] fail-closed production rules.
 */
export function getStore(): InvoiceStore {
  if (singletonStore) return singletonStore;
  const env = getEnv();
  logCall('getStore', {
    nodeEnv: env.nodeEnv,
    hasGcpProject: Boolean(env.googleCloudProject),
    allowFallback: env.allowMemoryStoreFallback,
  });

  if (env.nodeEnv === 'test') {
    singletonStore = new MemoryFileInvoiceStore(null);
    return singletonStore;
  }

  if (env.googleCloudProject && !env.googleCloudProject.includes('your_temporary')) {
    singletonStore = new FirestoreInvoiceStore();
    return singletonStore;
  }

  if (env.nodeEnv === 'production') {
    throw new Error('Production requires GOOGLE_CLOUD_PROJECT for Cloud Firestore ([ADR-008]).');
  }

  if (!env.allowMemoryStoreFallback) {
    throw new Error('GOOGLE_CLOUD_PROJECT is unset and ALLOW_MEMORY_STORE_FALLBACK=false.');
  }

  logWarn('store.using_dev_file_fallback', {});
  singletonStore = new MemoryFileInvoiceStore(path.join(env.repoRoot, '.data', 'dev-store.json'));
  return singletonStore;
}

/**
 * Allows unit/API tests to inject an isolated in-memory store instance.
 */
export function setTestStore(store: InvoiceStore | null): void {
  singletonStore = store;
}
