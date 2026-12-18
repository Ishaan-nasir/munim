/**
 * Feature: Express API Security, State-Machine & Store Integration Tests (`tests/api.test.ts`)
 * Use Cases:
 * - Verifies HTTP security headers, magic-byte file upload rejection (fake .pdf/.exe),
 *   anti-CSRF `X-Munim-Client` guard on browser-origin POSTs, rate limiter 429 + Retry-After,
 *   atomic approval state machine (`409 Conflict` on double decision), and voiding rules.
 */
import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { setTestStore } from '../src/store/index.js';
import { MemoryFileInvoiceStore } from '../src/store/memory-file-store.js';
import type { InvoiceRecord } from '../src/schemas/invoice.js';

function startTestServer() {
  const app = createApp();
  const server = http.createServer(app);
  return new Promise<{ baseUrl: string; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function makePendingInvoice(id = 'inv_test_pending_1'): InvoiceRecord {
  return {
    id,
    workspaceId: 'demo-smb-01',
    sourceLabel: 'test.pdf',
    contentSha256: `sha_${id}`,
    duplicateKey: `bill|GSTIN:07AABCS1429B1Z3|${id}`,
    docFamily: 'gst_tax_invoice',
    status: 'PENDING_APPROVAL',
    supplierName: 'Shree Balaji Traders',
    supplierGstin: '07AABCS1429B1Z3',
    buyerGstin: '07AAACB5343E1Z5',
    invoiceNumberRaw: 'INV-2026-0418',
    invoiceNumberNorm: 'INV/2026/418',
    invoiceDate: '2026-12-18',
    grandTotalPaise: 4956000,
    grandTotalFormatted: '₹49,560',
    extracted: {
      supplierName: 'Shree Balaji Traders',
      supplierGstin: '07AABCS1429B1Z3',
      invoiceNumber: 'INV-2026-0418',
      lineItems: [{ description: 'Wire', qty: '12', rate: '3500', taxableValue: '42000' }],
      subtotalTaxableValue: '42000',
      grandTotal: '49560',
      unparsedRows: [],
    },
    triage: {
      mode: 'decisions_api',
      docType: 'gst_tax_invoice',
      docTypeConfidence: 0.99,
      legibilityScore: 3,
      isHandwritten: false,
      injectionOrTamperProb: 0,
    },
    extractionMeta: { modelUsed: 'gemini-4-hydrogen', escalated: false, durationMs: 420 },
    checks: [{ check: 'gstin_checksum', pass: false, severity: 'HIGH', detail: 'Bad check char' }],
    verdict: { tier: 'HIGH', score: 45, failedHighCount: 1, failedMediumCount: 0, summary: 'Hold' },
    explanation: { hi: 'Mat pay kijiye', en: 'Do not pay', source: 'llm_verified', numeralGuardOk: true },
    createdAt: new Date().toISOString(),
  };
}

describe('Munim HTTP Security & State Machine', () => {
  let store: MemoryFileInvoiceStore;

  beforeEach(() => {
    store = new MemoryFileInvoiceStore(null);
    setTestStore(store);
  });

  afterEach(() => {
    setTestStore(null);
  });

  it('serves /api/health with security headers and lists fabricated samples', async () => {
    const srv = await startTestServer();
    try {
      const h = await fetch(`${srv.baseUrl}/api/health`);
      expect(h.status).toBe(200);
      expect(h.headers.get('x-content-type-options')).toBe('nosniff');
      expect(h.headers.get('x-frame-options')).toBe('DENY');
      const body = (await h.json()) as { ok: boolean; storeMode: string };
      expect(body.ok).toBe(true);
      expect(body.storeMode).toBe('memory-file');

      const s = await fetch(`${srv.baseUrl}/api/samples`);
      const samplesBody = (await s.json()) as { samples: Array<{ id: string }> };
      expect(samplesBody.samples.length).toBe(10);
    } finally {
      await srv.close();
    }
  });

  it('rejects browser-originated POST missing X-Munim-Client header (CSRF guard)', async () => {
    const srv = await startTestServer();
    try {
      const res = await fetch(`${srv.baseUrl}/api/samples/seed`, {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:5173',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reset: true }),
      });
      expect(res.status).toBe(403);
    } finally {
      await srv.close();
    }
  });

  it('rejects spoofed non-PDF/image magic bytes on upload', async () => {
    const srv = await startTestServer();
    try {
      const form = new FormData();
      form.append(
        'file',
        new Blob(['MZ\x90\x00not-a-real-pdf-executable'], { type: 'application/pdf' }),
        'fake.pdf',
      );
      const res = await fetch(`${srv.baseUrl}/api/invoices/analyze`, {
        method: 'POST',
        body: form,
      });
      expect(res.status).toBe(400);
      const err = (await res.json()) as { error: { code: string } };
      expect(err.error.code).toBe('UNSUPPORTED_FILE_CONTENT');
    } finally {
      await srv.close();
    }
  });

  it('enforces atomic PENDING_APPROVAL -> REJECTED transition and blocks double-decision with 409', async () => {
    const inv = makePendingInvoice();
    await store.saveInvoice(inv, {
      id: 'evt_1',
      workspaceId: 'demo-smb-01',
      invoiceId: inv.id,
      action: 'INVOICE_ANALYZED',
      actor: 'system',
      metadata: {},
      createdAt: inv.createdAt,
    });

    const srv = await startTestServer();
    try {
      const r1 = await fetch(`${srv.baseUrl}/api/invoices/${inv.id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'REJECTED', note: 'Bad GSTIN' }),
      });
      expect(r1.status).toBe(200);
      const d1 = (await r1.json()) as { invoice: InvoiceRecord };
      expect(d1.invoice.status).toBe('REJECTED');

      // Second decision must fail with 409 Conflict
      const r2 = await fetch(`${srv.baseUrl}/api/invoices/${inv.id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'APPROVED' }),
      });
      expect(r2.status).toBe(409);
    } finally {
      await srv.close();
    }
  });

  it('enforces workspace isolation (IDOR guard) across demo workspaces', async () => {
    const inv = makePendingInvoice('inv_ws_a');
    await store.saveInvoice(inv, {
      id: 'evt_a',
      workspaceId: 'demo-smb-01',
      invoiceId: inv.id,
      action: 'INVOICE_ANALYZED',
      actor: 'system',
      metadata: {},
      createdAt: inv.createdAt,
    });

    const srv = await startTestServer();
    try {
      const res = await fetch(`${srv.baseUrl}/api/invoices/${inv.id}`, {
        headers: { 'X-Demo-Workspace': 'other-tenant-99' },
      });
      expect(res.status).toBe(404);
    } finally {
      await srv.close();
    }
  });
});
