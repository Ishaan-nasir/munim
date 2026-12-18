/**
 * Feature: Vitest Configuration for Munim Server
 * Use Cases:
 * - Runs deterministic pure-code unit tests for integer-paise checks and API security routes.
 * - Keeps test execution isolated and fast in Node.js without touching production Firestore.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 15000,
  },
});
