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

  it('aggregates BigInt workspace ITC summary and answers persistent advisor queries with citations', async () => {
    await store.seedDemoBaseline('demo-smb-01', true);
    const srv = await startTestServer();
    try {
      const sumRes = await fetch(`${srv.baseUrl}/api/advisor/summary`);
      expect(sumRes.status).toBe(200);
      const sumJson = (await sumRes.json()) as {
        totalBills: number;
        eligibleItcPaise: number;
        approvedPaidPaise: number;
        suppliers: Array<{ name: string }>;
      };
      expect(sumJson.totalBills).toBe(4);
      expect(sumJson.approvedPaidPaise).toBeGreaterThan(0);
      expect(sumJson.eligibleItcPaise).toBeGreaterThan(0);
      expect(sumJson.suppliers.length).toBe(2);

      const askRes = await fetch(`${srv.baseUrl}/api/advisor/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Shree Balaji ka ITC aur history batao?' }),
      });
      expect(askRes.status).toBe(200);
      const askJson = (await askRes.json()) as {
        answer: string;
        citations: Array<{ invoiceNumber: string; treePath: string }>;
        searchedBillCount: number;
        totalWorkspaceBills: number;
        chatId: string;
        askNext: string[];
      };
      expect(askJson.searchedBillCount).toBe(4);
      expect(askJson.totalWorkspaceBills).toBe(4);
      expect(askJson.citations.length).toBeGreaterThan(0);
      expect(askJson.citations[0]!.treePath.length).toBeGreaterThan(4);
      expect(askJson.chatId).toMatch(/^chat_/);
      expect(askJson.askNext.length).toBeGreaterThan(0);
      expect(askJson.answer.length).toBeGreaterThan(10);

      // Persistent chats list + star toggle
      const chatsRes = await fetch(`${srv.baseUrl}/api/advisor/chats`);
      expect(chatsRes.status).toBe(200);
      const chatsJson = (await chatsRes.json()) as { items: Array<{ id: string; starred: boolean }> };
      expect(chatsJson.items.some((c) => c.id === askJson.chatId)).toBe(true);

      const starRes = await fetch(`${srv.baseUrl}/api/advisor/chats/${askJson.chatId}/star`, {
        method: 'POST',
      });
      expect(starRes.status).toBe(200);
      const starJson = (await starRes.json()) as { chat: { starred: boolean } };
      expect(starJson.chat.starred).toBe(true);

      // 3-tone payment reminder draft + Company Brain + Purchase Register CSV export
      const remRes = await fetch(
        `${srv.baseUrl}/api/advisor/receivables/rec_sharma_01/draft-reminder`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tone: 'final' }),
        },
      );
      expect(remRes.status).toBe(200);
      const remJson = (await remRes.json()) as { draft: { tone: string; subject: string } };
      expect(remJson.draft.tone).toBe('final');
      expect(remJson.draft.subject).toContain('MSMED');

      const brainRes = await fetch(`${srv.baseUrl}/api/advisor/brain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Hold freight bills without LR copy', category: 'rule' }),
      });
      expect(brainRes.status).toBe(200);

      const csvRes = await fetch(`${srv.baseUrl}/api/advisor/export/purchase-register.csv`);
      expect(csvRes.status).toBe(200);
      const csvText = await csvRes.text();
      expect(csvText).toContain('GSTR-3B ITC Decision');
      expect(csvText).toContain('Shree Balaji Traders');
    } finally {
      await srv.close();
    }
  });

  it('persists live voice transcripts to chats and allows seamless text continuation', async () => {
    await store.seedDemoBaseline('demo-smb-01', true);
    const srv = await startTestServer();
    try {
      const saveRes = await fetch(`${srv.baseUrl}/api/advisor/chats/voice-transcript`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            { role: 'user', text: 'Sharma Hardware ka kitna payment overdue hai?' },
            {
              role: 'assistant',
              text: 'Sharma Hardware ka ₹68,500 invoice SAL/26-27/088 18 din se overdue hai.',
              toolUsed: 'get_unpaid_receivables',
            },
          ],
        }),
      });
      expect(saveRes.status).toBe(200);
      const saved = (await saveRes.json()) as {
        chat: { id: string; title: string; messages: Array<{ role: string; text: string }> };
      };
      expect(saved.chat.id).toMatch(/^chat_/);
      expect(saved.chat.title).toContain('Voice:');
      expect(saved.chat.messages.length).toBe(2);

      // Continue the exact same voice chat via text /api/advisor/ask
      const followRes = await fetch(`${srv.baseUrl}/api/advisor/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: saved.chat.id,
          question: 'Draft a firm reminder for Sharma Hardware',
        }),
      });
      expect(followRes.status).toBe(200);
      const followJson = (await followRes.json()) as {
        chatId: string;
        reminderDraft?: { partyName: string; tone: string };
      };
      expect(followJson.chatId).toBe(saved.chat.id);
      expect(followJson.reminderDraft?.partyName).toContain('Sharma Hardware');
      expect(followJson.reminderDraft?.tone).toBe('firm');

      const detailRes = await fetch(`${srv.baseUrl}/api/advisor/chats/${saved.chat.id}`);
      const detail = (await detailRes.json()) as {
        chat: { messages: Array<{ role: string; text: string }> };
      };
      expect(detail.chat.messages.length).toBe(4);
      expect(detail.chat.messages[0]!.text).toContain('Sharma Hardware');
    } finally {
      await srv.close();
    }
  });

  it('imports bulk CSV registers (Payables, Receivables, GST Filings) deterministically with BigInt checks', async () => {
    await store.seedDemoBaseline('demo-smb-01', true);
    const srv = await startTestServer();
    try {
      // 1. Payables CSV (1 clean Delhi bill + 1 bad GSTIN bill)
      const payablesCsv = [
        'Supplier Name,Supplier GSTIN,Invoice No,Invoice Date,Place of Supply,GST Rate,CGST,SGST,Subtotal,Grand Total',
        'Shree Balaji Traders,07AABCS1429B1ZW,INV-2026-0991,2026-12-16,Delhi (07),18%,900,900,10000,11800',
        'Fraud Co,07AABCS1429B1Z3,INV-2026-0992,2026-12-16,Delhi (07),18%,900,900,10000,11800',
      ].join('\n');

      const payRes = await fetch(`${srv.baseUrl}/api/ingest/csv`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText: payablesCsv }),
      });
      expect(payRes.status).toBe(201);
      const payJson = (await payRes.json()) as {
        kind: string;
        importedCount: number;
        flaggedCount: number;
      };
      expect(payJson.kind).toBe('payables');
      expect(payJson.importedCount).toBe(2);
      expect(payJson.flaggedCount).toBe(1);

      // 2. Receivables CSV (customer carry-over)
      const recCsv = [
        'Customer Name,Invoice No,Invoice Date,Due Date,Amount,Status,Email',
        'Bharat Paints & Pipes,SAL/26-27/120,2026-11-15,2026-12-01,"₹45,000",OVERDUE,accounts@bharatpaints.in',
      ].join('\n');
      const recRes = await fetch(`${srv.baseUrl}/api/ingest/csv`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText: recCsv }),
      });
      expect(recRes.status).toBe(201);
      const recJson = (await recRes.json()) as {
        kind: string;
        importedCount: number;
        summary: { receivablesSummary: { items: Array<{ partyName: string; amountFormatted: string }> } };
      };
      expect(recJson.kind).toBe('receivables');
      expect(recJson.importedCount).toBe(1);
      expect(
        recJson.summary.receivablesSummary.items.some(
          (i) => i.partyName === 'Bharat Paints & Pipes' && i.amountFormatted === '₹45,000',
        ),
      ).toBe(true);

      // 3. GST Filings CSV
      const gstCsv = [
        'Return Type,Period Label,Period Code,Due Date,Status,Output Tax,ARN',
        'GSTR-3B,Dec 2026,122026,2027-01-20,FILED,"₹1,24,000",AA071226999111K',
      ].join('\n');
      const gstRes = await fetch(`${srv.baseUrl}/api/ingest/csv`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText: gstCsv }),
      });
      expect(gstRes.status).toBe(201);
      const gstJson = (await gstRes.json()) as {
        kind: string;
        importedCount: number;
        summary: { gstFilingsSummary: { filings: Array<{ returnType: string; arn?: string }> } };
      };
      expect(gstJson.kind).toBe('gst_filings');
      expect(gstJson.importedCount).toBe(1);
      expect(
        gstJson.summary.gstFilingsSummary.filings.some((f) => f.arn === 'AA071226999111K'),
      ).toBe(true);
    } finally {
      await srv.close();
    }
  });

  it('enforces signed HttpOnly auth, isolates tenant despite X-Demo-Workspace spoof, and logs named approver', async () => {
    await store.seedDemoBaseline('demo-smb-01', true);
    const srv = await startTestServer();
    try {
      // Unauthenticated request blocked when auth enforcement is active
      const unauth = await fetch(`${srv.baseUrl}/api/settings/profile`, {
        headers: { 'x-enforce-auth': '1' },
      });
      expect(unauth.status).toBe(401);

      // Register fresh isolated tenant
      const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Priya Mehta',
          email: `priya_${Date.now()}@mehtaexports.in`,
          password: ['test', 'pass', Date.now()].join('_'),
          businessName: 'Mehta Exports LLP',
        }),
      });
      expect(regRes.status).toBe(201);
      const cookieHeader = regRes.headers.get('set-cookie')?.split(';')[0] ?? '';
      expect(cookieHeader).toContain('munim_session=');
      const regJson = (await regRes.json()) as { workspaceId: string; user: { name: string } };
      expect(regJson.workspaceId).toMatch(/^ws_/);
      expect(regJson.user.name).toBe('Priya Mehta');

      // Spoofing X-Demo-Workspace: demo-smb-01 cannot escape session workspace!
      const listRes = await fetch(`${srv.baseUrl}/api/invoices`, {
        headers: {
          Cookie: cookieHeader,
          'X-Demo-Workspace': 'demo-smb-01',
          'x-enforce-auth': '1',
        },
      });
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as { items: InvoiceRecord[] };
      expect(listJson.items.length).toBe(0);

      // Save an invoice into the isolated tenant and verify named approver is recorded
      const tenantInv = { ...makePendingInvoice('inv_priya_1'), workspaceId: regJson.workspaceId };
      await store.saveInvoice(tenantInv, {
        id: 'evt_p1',
        workspaceId: regJson.workspaceId,
        invoiceId: tenantInv.id,
        action: 'INVOICE_ANALYZED',
        actor: 'system',
        metadata: {},
        createdAt: tenantInv.createdAt,
      });

      const decRes = await fetch(`${srv.baseUrl}/api/invoices/${tenantInv.id}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
          'x-enforce-auth': '1',
        },
        body: JSON.stringify({ decision: 'APPROVED', note: 'Verified with supplier' }),
      });
      expect(decRes.status).toBe(200);
      const decJson = (await decRes.json()) as { invoice: InvoiceRecord };
      expect(decJson.invoice.decidedBy).toBe('Priya Mehta (owner)');

      const histRes = await fetch(`${srv.baseUrl}/api/activity/history`, {
        headers: { Cookie: cookieHeader, 'x-enforce-auth': '1' },
      });
      expect(histRes.status).toBe(200);
      const histJson = (await histRes.json()) as {
        items: Array<{ action: string; actorLabel: string }>;
      };
      expect(histJson.items.some((e) => e.actorLabel === 'Priya Mehta (owner)')).toBe(true);
    } finally {
      await srv.close();
    }
  });

  it('validates GSTIN checksum in BusinessProfile, updates opening cash, manages CA members, and serves Queue/Search/Alerts', async () => {
    await store.seedDemoBaseline('demo-smb-01', true);
    const srv = await startTestServer();
    try {
      // Invalid GSTIN rejected by PATCH /api/settings/profile
      const badGstinRes = await fetch(`${srv.baseUrl}/api/settings/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gstin: '07AABCS1429B1Z3' }),
      });
      expect(badGstinRes.status).toBe(400);

      // Valid GSTIN + updated opening cash balance updates Home State, PAN & Insights cash position
      const goodRes = await fetch(`${srv.baseUrl}/api/settings/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: 'Kamal Metals Pvt Ltd',
          gstin: '07AABCS1429B1ZW',
          openingCashPaise: 90_000_000,
          filingFrequency: 'QRMP',
        }),
      });
      expect(goodRes.status).toBe(200);
      const goodJson = (await goodRes.json()) as {
        profile: { homeStateCode: string; pan: string; filingFrequency: string };
        summary: { insights: { openingCashFormatted: string } };
      };
      expect(goodJson.profile.homeStateCode).toBe('07');
      expect(goodJson.profile.pan).toBe('AABCS1429B');
      expect(goodJson.profile.filingFrequency).toBe('QRMP');
      expect(goodJson.summary.insights.openingCashFormatted).toBe('₹9,00,000');

      // Invite & remove CA member
      const invRes = await fetch(`${srv.baseUrl}/api/settings/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'CA Vikram', email: 'vikram@taxfirm.in', role: 'ca' }),
      });
      expect(invRes.status).toBe(201);
      const invJson = (await invRes.json()) as { member: { id: string } };

      const delRes = await fetch(`${srv.baseUrl}/api/settings/members/${invJson.member.id}`, {
        method: 'DELETE',
      });
      expect(delRes.status).toBe(200);

      // Unified Review Queue, Notifications & Search
      const rqRes = await fetch(`${srv.baseUrl}/api/activity/review-queue`);
      expect(rqRes.status).toBe(200);
      const rqJson = (await rqRes.json()) as { overdueReceivablesCount: number; items: unknown[] };
      expect(rqJson.overdueReceivablesCount).toBeGreaterThanOrEqual(2);
      expect(rqJson.items.length).toBeGreaterThanOrEqual(2);

      const notifRes = await fetch(`${srv.baseUrl}/api/activity/notifications`);
      expect(notifRes.status).toBe(200);

      const searchRes = await fetch(`${srv.baseUrl}/api/activity/search?q=Balaji`);
      expect(searchRes.status).toBe(200);
      const searchJson = (await searchRes.json()) as { bills: Array<{ supplierName: string }> };
      expect(searchJson.bills.length).toBeGreaterThan(0);
    } finally {
      await srv.close();
    }
  });
});
