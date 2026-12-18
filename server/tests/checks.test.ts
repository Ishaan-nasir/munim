/**
 * Feature: Deterministic Verification Engine Unit Tests (`tests/checks.test.ts`)
 * Use Cases:
 * - Verifies all 6 pure-code checks with valid bills and planted fraud/compliance errors:
 *   1. GSTIN mod-36 checksum & state codes (expected vs actual check digit)
 *   2. Line-item & grand-total BigInt paise arithmetic (+ round-off notation & ±₹1 tolerance)
 *   3. GST rate slabs & CGST/SGST (intra-state) vs IGST (inter-state)
 *   4. FY-aware duplicate invoice number normalization
 *   5. Indian lakh/crore amount-in-words matching & graceful degradation
 *   6. Supplier historical outlier (>3× median / >mean+2*sd)
 * - Verifies `numeralGuard` and `renderDeterministicExplanation`.
 */
import { describe, expect, it } from 'vitest';
import {
  checkAmountInWords,
  parseAmountInWordsToPaise,
} from '../src/checks/amount-in-words.js';
import { checkSupplierAnomaly } from '../src/checks/anomaly.js';
import { checkArithmetic } from '../src/checks/arithmetic.js';
import { renderDeterministicExplanation } from '../src/checks/deterministic-explain.js';
import { checkInvoiceDateSanity, parseIndianDateUtcMs } from '../src/checks/dates.js';
import {
  buildDuplicateKey,
  buildFallbackDuplicateKey,
  normaliseInvoiceNumber,
} from '../src/checks/duplicate-key.js';
import { computeFinancialExposure } from '../src/checks/exposure.js';
import { computeMsmeInterestPaise, computeTrappedGstPaise } from '../src/advisor/insights-engine.js';
import { buildWorkspaceTreeIndex, walkTreeForQuery } from '../src/advisor/tree-index.js';
import { checkGstRules } from '../src/checks/gst-rules.js';
import { checkVendorGstinConsistency } from '../src/checks/gstin-registry.js';
import {
  checkGstinValidity,
  computeGstinCheckDigit,
  isKnownStateCode,
  isValidGstinChecksum,
} from '../src/checks/gstin.js';
import {
  formatPaiseINR,
  parseAmountToPaise,
  parseRateToBasisPoints,
} from '../src/checks/money.js';
import { verifyExplanationNumerals } from '../src/checks/numeral-guard.js';
import { runAllVerificationChecks } from '../src/checks/run-checks.js';
import {
  buildDemoBaselineInvoices,
  MemoryFileInvoiceStore,
} from '../src/store/memory-file-store.js';
import { detectCsvRegisterKind, parseCsvRows } from '../src/advisor/bulk-import.js';
import type { ExtractedInvoice, TriageResult } from '../src/schemas/invoice.js';

const VALID_DELHI_GSTIN = `07AABCS1429B1Z${computeGstinCheckDigit('07AABCS1429B1Z')}`;
const VALID_DELHI_BUYER = `07AAACB5343E1Z${computeGstinCheckDigit('07AAACB5343E1Z')}`;
const VALID_MH_BUYER = `27AAACB5343E1Z${computeGstinCheckDigit('27AAACB5343E1Z')}`;

const CLEAN_TRIAGE: TriageResult = {
  mode: 'decisions_api',
  docType: 'gst_tax_invoice',
  docTypeConfidence: 0.99,
  legibilityScore: 2.9,
  isHandwritten: false,
  injectionOrTamperProb: 0.01,
};

function makeValidIntraInvoice(overrides: Partial<ExtractedInvoice> = {}): ExtractedInvoice {
  return {
    documentTitle: 'TAX INVOICE',
    supplierName: 'Shree Balaji Traders',
    supplierGstin: VALID_DELHI_GSTIN,
    buyerName: 'Kamal Hardware Store',
    buyerGstin: VALID_DELHI_BUYER,
    invoiceNumber: 'INV-2026-0418',
    invoiceDate: '2026-12-18',
    placeOfSupply: 'Delhi (07)',
    lineItems: [
      {
        description: 'Copper Wire 2.5mm',
        hsnSac: '8544',
        qty: '12',
        rate: '3500.00',
        taxableValue: '42,000.00',
      },
    ],
    subtotalTaxableValue: '₹42,000.00',
    gstRatePct: '18%',
    cgstAmount: '3,780.00',
    sgstAmount: '3,780.00',
    igstAmount: '0.00',
    taxTotal: '7,560.00',
    grandTotal: '49,560.00',
    amountInWords: 'Rupees Forty Nine Thousand Five Hundred Sixty Only',
    unparsedRows: [],
    ...overrides,
  };
}

describe('Money & BigInt paise parser', () => {
  it('parses Indian commas, currency markers, and OCR negative round-off notations without floats', () => {
    expect(parseAmountToPaise('₹1,23,456.78')).toEqual({ ok: true, paise: 12345678n });
    expect(parseAmountToPaise('Rs. 49,560/-')).toEqual({ ok: true, paise: 4956000n });
    expect(parseAmountToPaise('(-)0.34')).toEqual({ ok: true, paise: -34n });
    expect(parseAmountToPaise('( - )0.40')).toEqual({ ok: true, paise: -40n });
    expect(parseAmountToPaise('(100.50)')).toEqual({ ok: true, paise: -10050n });
    expect(formatPaiseINR(12345678n)).toBe('₹1,23,456.78');
    expect(formatPaiseINR(4956000n)).toBe('₹49,560');
  });

  it('parses composite GST rates like 9+9% into basis points', () => {
    expect(parseRateToBasisPoints('9+9%')).toEqual({ ok: true, value: 1800n, components: 2 });
    expect(parseRateToBasisPoints('0.25%')).toEqual({ ok: true, value: 25n, components: 1 });
  });
});

describe('Check 1: GSTIN format + mod-36 checksum', () => {
  it('accepts valid GSTINs and rejects planted bad check digit with exact expected letter', () => {
    expect(isValidGstinChecksum(VALID_DELHI_GSTIN)).toBe(true);
    expect(isKnownStateCode(VALID_DELHI_GSTIN)).toBe(true);

    // Deliberately tamper 15th char
    const badCheck = VALID_DELHI_GSTIN[14] === '3' ? '4' : '3';
    const tampered = VALID_DELHI_GSTIN.slice(0, 14) + badCheck;
    const res = checkGstinValidity(tampered, 'gst_tax_invoice');
    expect(res.pass).toBe(false);
    expect(res.severity).toBe('HIGH');
    expect(res.detail).toContain(`expected '${VALID_DELHI_GSTIN[14]}'`);
  });

  it('flags unallocated state code 99 even if checksum matches', () => {
    const first14 = '99AABCS1429B1Z';
    const unalloc = first14 + computeGstinCheckDigit(first14);
    const res = checkGstinValidity(unalloc, 'gst_tax_invoice');
    expect(res.pass).toBe(false);
    expect(res.detail).toContain('not an allocated Indian GST state code');
  });
});

describe('Check 2: Line-item & grand total arithmetic', () => {
  it('passes clean bill and ±₹1 round-off adjustments', () => {
    const inv = makeValidIntraInvoice({
      roundOff: '(-)0.40',
      grandTotal: '49,559.60',
    });
    const res = checkArithmetic(inv);
    expect(res.check.pass).toBe(true);
    expect(res.grandTotalPaise).toBe(4955960n);
  });

  it('catches inflated line item and inflated grand total', () => {
    const inv = makeValidIntraInvoice({
      grandTotal: '55,560.00', // inflated by ₹6,000
    });
    const res = checkArithmetic(inv);
    expect(res.check.pass).toBe(false);
    expect(res.check.severity).toBe('HIGH');
    expect(res.check.detail).toContain('printed Grand Total ₹55,560');
  });
});

describe('Check 3: GST slab & intra/inter-state split', () => {
  it('passes valid inter-state IGST and rejects CGST/SGST on inter-state supply', () => {
    const validIgst = makeValidIntraInvoice({
      buyerGstin: VALID_MH_BUYER,
      placeOfSupply: 'Maharashtra (27)',
      cgstAmount: '0',
      sgstAmount: '0',
      igstAmount: '7,560.00',
    });
    expect(checkGstRules(validIgst, 'gst_tax_invoice', 4200000n, 756000n).pass).toBe(true);

    const wrongSplit = makeValidIntraInvoice({
      buyerGstin: VALID_MH_BUYER,
      placeOfSupply: 'Maharashtra (27)',
    });
    const badRes = checkGstRules(wrongSplit, 'gst_tax_invoice', 4200000n, 756000n);
    expect(badRes.pass).toBe(false);
    expect(badRes.detail).toContain('must charge IGST');
  });

  it('rejects non-standard GST slab like 15%', () => {
    const badSlab = makeValidIntraInvoice({ gstRatePct: '15%' });
    const res = checkGstRules(badSlab, 'gst_tax_invoice', 4200000n, 756000n);
    expect(res.pass).toBe(false);
    expect(res.detail).toContain('15% is not in permitted Indian GST slabs');
  });
});

describe('Check 4: FY-aware duplicate key normalization', () => {
  it('collapses punctuation/zero/FY variants while separating different FYs and credit notes', () => {
    expect(normaliseInvoiceNumber('INV/2026-27/00418')).toBe('INV/FY2627/418');
    expect(normaliseInvoiceNumber('inv-26-27-418')).toBe('INV/FY2627/418');
    expect(normaliseInvoiceNumber('KT/25-26/0187')).not.toBe(
      normaliseInvoiceNumber('KT/26-27/0187'),
    );

    const invKey = buildDuplicateKey(VALID_DELHI_GSTIN, 'A', 'INV-0418', 'gst_tax_invoice');
    const cnKey = buildDuplicateKey(VALID_DELHI_GSTIN, 'A', 'INV-0418', 'credit_note');
    expect(invKey).not.toBe(cnKey);
  });
});

describe('Check 5: Indian lakh/crore amount in words', () => {
  it('parses lakh/crore + paise accurately and flags real mismatch', () => {
    expect(
      parseAmountInWordsToPaise('Rupees Twelve Lakh Forty Five Thousand Six Hundred Only'),
    ).toEqual({ ok: true, paise: 124560000n });
    expect(
      parseAmountInWordsToPaise('One Crore Five Hundred Rupees and Fifty Paise Only'),
    ).toEqual({ ok: true, paise: 1000050050n });

    const mismatch = checkAmountInWords('Rupees Fifty Five Thousand Only', 4956000n, 'gst_tax_invoice');
    expect(mismatch.pass).toBe(false);
    expect(mismatch.severity).toBe('HIGH');

    // Graceful handling when handwritten text is unparseable
    const messy = checkAmountInWords('Chalis hazar rupaye matra', 4000000n, 'kacha_bill');
    expect(messy.pass).toBe(true);
  });
});

describe('Check 6: Supplier historical anomaly', () => {
  it('flags >3x median spike once >=2 prior bills exist', () => {
    const history = [1200000n, 1500000n, 1400000n]; // ₹12k–15k
    expect(checkSupplierAnomaly(1600000n, history).pass).toBe(true);
    const spike = checkSupplierAnomaly(5500000n, history); // ₹55k > 3×₹14k
    expect(spike.pass).toBe(false);
    expect(spike.severity).toBe('MEDIUM');
  });
});

describe('End-to-end verdict, numeralGuard & deterministic fallback explanation', () => {
  it('flags HIGH risk on 60s demo bill (wrong GSTIN + duplicate) and generates grounded explanation', () => {
    const badCheck = VALID_DELHI_GSTIN[14] === '3' ? '4' : '3';
    const inv = makeValidIntraInvoice({
      supplierGstin: VALID_DELHI_GSTIN.slice(0, 14) + badCheck,
    });
    const out = runAllVerificationChecks({
      extracted: inv,
      triage: CLEAN_TRIAGE,
      duplicateMatch: {
        existingInvoiceId: 'inv_prev_01',
        existingInvoiceNumber: 'INV-2026-0418',
        existingStatus: 'APPROVED',
        existingDate: '2026-12-14',
      },
      priorApprovedPaise: [4500000n, 4800000n],
    });

    expect(out.verdict.tier).toBe('HIGH');
    expect(out.verdict.failedHighCount).toBe(2);

    const exp = renderDeterministicExplanation(
      inv,
      out.docFamily,
      out.grandTotalFormatted,
      out.checks,
      out.verdict,
    );
    expect(exp.hi).toContain('GSTIN galat hai');
    expect(exp.hi).toContain('duplicate');

    const corpus = [
      out.grandTotalFormatted,
      ...out.checks.map((c) => c.detail),
      inv.invoiceNumber,
      inv.subtotalTaxableValue,
      inv.grandTotal,
    ];
    expect(verifyExplanationNumerals(exp.en, corpus).ok).toBe(true);
    expect(verifyExplanationNumerals('Pay ₹9,99,999 immediately!', corpus).ok).toBe(false);
  });

  it('computes non-double-counted BigInt paise exposure and blocked/eligible ITC', () => {
    const cleanOut = runAllVerificationChecks({
      extracted: makeValidIntraInvoice(),
      triage: CLEAN_TRIAGE,
      duplicateMatch: null,
      priorApprovedPaise: [],
    });
    expect(cleanOut.exposure.totalAtRiskPaise).toBe(0);
    expect(cleanOut.exposure.eligibleItcPaise).toBe(756000);
    expect(cleanOut.exposure.blockedItcPaise).toBe(0);

    const badCheck = VALID_DELHI_GSTIN[14] === '3' ? '4' : '3';
    const trapOut = runAllVerificationChecks({
      extracted: makeValidIntraInvoice({ supplierGstin: VALID_DELHI_GSTIN.slice(0, 14) + badCheck }),
      triage: CLEAN_TRIAGE,
      duplicateMatch: {
        existingInvoiceId: 'inv_prev_01',
        existingInvoiceNumber: 'INV-2026-0418',
        existingStatus: 'APPROVED',
        existingDate: '2026-12-14',
      },
      priorApprovedPaise: [],
    });
    expect(trapOut.exposure.duplicateExposurePaise).toBe(4956000);
    expect(trapOut.exposure.blockedItcPaise).toBe(756000);
    expect(trapOut.exposure.totalAtRiskPaise).toBe(4956000);
    expect(trapOut.exposure.eligibleItcPaise).toBe(0);

    const customExp = computeFinancialExposure({
      docFamily: 'gst_tax_invoice',
      checks: [
        { check: 'gstin_checksum', pass: false, severity: 'HIGH', detail: 'bad' },
        { check: 'line_and_total_arithmetic', pass: false, severity: 'HIGH', detail: 'bad' },
      ],
      subtotalPaise: 1000000n,
      taxTotalPaise: 180000n,
      grandTotalPaise: 1280000n,
    });
    expect(customExp.blockedItcPaise).toBe(180000);
    expect(customExp.overchargePaise).toBe(100000);
    expect(customExp.totalAtRiskPaise).toBe(280000);
  });

  it('detects vendor-GSTIN conflicts across persistent workspace history (Layer 2)', () => {
    const prior = [
      {
        id: 'inv_1',
        workspaceId: 'ws',
        sourceLabel: 's1',
        contentSha256: 'h1',
        duplicateKey: 'k1',
        docFamily: 'gst_tax_invoice' as const,
        status: 'APPROVED' as const,
        supplierName: 'Shree Balaji Traders',
        supplierGstin: VALID_DELHI_GSTIN,
        buyerGstin: VALID_MH_BUYER,
        invoiceNumberRaw: 'INV-101',
        invoiceNumberNorm: 'inv101',
        invoiceDate: '2026-12-10',
        grandTotalPaise: 4956000,
        grandTotalFormatted: '₹49,560',
        extracted: makeValidIntraInvoice(),
        triage: CLEAN_TRIAGE,
        extractionMeta: { modelUsed: 'gemini-4-hydrogen', escalated: false, durationMs: 10 },
        checks: [],
        verdict: { tier: 'LOW' as const, score: 0, failedHighCount: 0, failedMediumCount: 0, summary: 'ok' },
        explanation: { hi: 'ok', en: 'ok', source: 'deterministic_fallback' as const },
        createdAt: '2026-12-10T00:00:00Z',
      },
    ];

    const conflict = checkVendorGstinConsistency('Shree Balaji Traders', VALID_MH_BUYER, prior);
    expect(conflict).not.toBeNull();
    expect(conflict?.pass).toBe(false);
    expect(conflict?.severity).toBe('HIGH');
    expect(conflict?.meta?.status).toBe('VENDOR_GSTIN_CHANGED');
  });

  it('validates Indian date formats, MSMED s.16 compound interest, and 5-branch vectorless tree recall', () => {
    expect(parseIndianDateUtcMs('14-Dec-26')).not.toBeNull();
    expect(parseIndianDateUtcMs('04/08/2026 03:05 PM [26Kms]')).not.toBeNull();

    const preGst = checkInvoiceDateSanity('2016-05-01', 'gst_tax_invoice');
    expect(preGst.pass).toBe(false);
    expect(preGst.severity).toBe('HIGH');

    const msmeInterest = computeMsmeInterestPaise(6_850_000n, 18);
    expect(msmeInterest).toBe(68406n);

    const trapped = computeTrappedGstPaise(6_850_000n);
    expect(trapped).toBe(1_044_915n);

    const tree = buildWorkspaceTreeIndex(
      [],
      [],
      [],
      [
        {
          id: 'b_1',
          workspaceId: 'ws',
          text: 'Review ceiling ₹25,000 before releasing payout',
          category: 'rule',
          createdAt: '2026-12-10T00:00:00Z',
        },
      ],
      [
        {
          id: 'c_1',
          workspaceId: 'ws',
          title: 'Sharma Hardware Overdue Follow-Up',
          starred: true,
          summaryNote: 'Discussed ₹68,500 overdue invoice SAL/26-27/088',
          messages: [],
          createdAt: '2026-12-16T00:00:00Z',
          updatedAt: '2026-12-16T00:00:00Z',
        },
      ],
    );
    expect(tree.branchCounts.companyBrain).toBe(1);
    expect(tree.branchCounts.pastChats).toBe(1);
    const walked = walkTreeForQuery(tree, 'What did we discuss in previous chat about Sharma?');
    expect(walked[0]?.branch).toBe('past_chats');
  });

  it('enforces date-aware GST 2.0 slabs (effective 22 Sep 2025) and Place of Supply precedence', () => {
    // Pre-reform date (21 Sep 2025): 12% and 28% valid; 40% invalid
    const pre12 = makeValidIntraInvoice({
      invoiceDate: '2025-09-21',
      gstRatePct: '12%',
      cgstAmount: '2,520.00',
      sgstAmount: '2,520.00',
      taxTotal: '5,040.00',
      grandTotal: '47,040.00',
    });
    expect(checkGstRules(pre12, 'gst_tax_invoice', 4200000n, 504000n).pass).toBe(true);

    const pre40 = makeValidIntraInvoice({
      invoiceDate: '2025-09-21',
      gstRatePct: '40%',
      cgstAmount: '8,400.00',
      sgstAmount: '8,400.00',
      taxTotal: '16,800.00',
      grandTotal: '58,800.00',
    });
    expect(checkGstRules(pre40, 'gst_tax_invoice', 4200000n, 1680000n).pass).toBe(false);

    // Post-reform GST 2.0 date (22 Sep 2025 and Dec 2026): 18% and 40% valid; 12% and 28% rejected
    const post40 = makeValidIntraInvoice({
      invoiceDate: '2025-09-22',
      gstRatePct: '40%',
      cgstAmount: '8,400.00',
      sgstAmount: '8,400.00',
      taxTotal: '16,800.00',
      grandTotal: '58,800.00',
    });
    expect(checkGstRules(post40, 'gst_tax_invoice', 4200000n, 1680000n).pass).toBe(true);

    const post12 = makeValidIntraInvoice({
      invoiceDate: '2026-12-18',
      gstRatePct: '12%',
      cgstAmount: '2,520.00',
      sgstAmount: '2,520.00',
      taxTotal: '5,040.00',
      grandTotal: '47,040.00',
    });
    const post12Res = checkGstRules(post12, 'gst_tax_invoice', 4200000n, 504000n);
    expect(post12Res.pass).toBe(false);
    expect(post12Res.detail).toContain('from 22 Sep 2025');

    // Place of Supply precedence: Delhi supplier (07), Delhi buyer GSTIN (07),
    // but Place of Supply is Maharashtra (27) -> must charge IGST, not CGST+SGST.
    const posOverridesBuyerCgst = makeValidIntraInvoice({
      buyerGstin: VALID_DELHI_BUYER,
      placeOfSupply: 'Maharashtra (27)',
    });
    const posWrong = checkGstRules(posOverridesBuyerCgst, 'gst_tax_invoice', 4200000n, 756000n);
    expect(posWrong.pass).toBe(false);
    expect(posWrong.detail).toContain('Inter-state supply (state 07 -> 27)');

    const posOverridesBuyerIgst = makeValidIntraInvoice({
      buyerGstin: VALID_DELHI_BUYER,
      placeOfSupply: 'Maharashtra (27)',
      cgstAmount: '0',
      sgstAmount: '0',
      igstAmount: '7,560.00',
    });
    expect(checkGstRules(posOverridesBuyerIgst, 'gst_tax_invoice', 4200000n, 756000n).pass).toBe(true);

    // Fallback to buyer GSTIN state when Place of Supply is absent
    const noPosInter = makeValidIntraInvoice({
      buyerGstin: VALID_MH_BUYER,
      placeOfSupply: '',
      cgstAmount: '0',
      sgstAmount: '0',
      igstAmount: '7,560.00',
    });
    expect(checkGstRules(noPosInter, 'gst_tax_invoice', 4200000n, 756000n).pass).toBe(true);
  });

  it('produces seed baseline records whose GSTINs, check lists, and verdicts match runAllVerificationChecks (B1/B3)', () => {
    const seeds = buildDemoBaselineInvoices('demo-smb-01');
    expect(seeds.length).toBe(4);

    // Chronological order for historical totals parity
    const chrono = [...seeds].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (let i = 0; i < chrono.length; i += 1) {
      const rec = chrono[i]!;
      expect(isValidGstinChecksum(rec.supplierGstin)).toBe(true);
      expect(rec.checks.length).toBeGreaterThanOrEqual(8);

      const priorApprovedPaise = chrono
        .slice(0, i)
        .filter((p) => p.supplierGstin === rec.supplierGstin)
        .map((p) => BigInt(p.grandTotalPaise));

      const rerun = runAllVerificationChecks({
        extracted: rec.extracted,
        triage: rec.triage,
        duplicateMatch: null,
        priorApprovedPaise,
      });

      expect(rec.verdict.tier).toBe(rerun.verdict.tier);
      expect(rec.verdict.score).toBe(rerun.verdict.score);
      expect(rec.checks.map((c) => ({ check: c.check, pass: c.pass, severity: c.severity }))).toEqual(
        rerun.checks.map((c) => ({ check: c.check, pass: c.pass, severity: c.severity })),
      );
    }
  });

  it('catches duplicate invoice via fallback supplier-name key even when GSTIN check digit is tampered', async () => {
    const store = new MemoryFileInvoiceStore(null);
    await store.seedDemoBaseline('demo-smb-01', true);

    const primaryKey = buildDuplicateKey(
      '07AABCS1429B1Z3',
      'Shree Balaji Traders',
      'INV-2026-0418',
      'gst_tax_invoice',
    );
    const fallbackKey = buildFallbackDuplicateKey(
      'Shree Balaji Traders',
      'INV-2026-0418',
      'gst_tax_invoice',
    );
    const match = await store.findDuplicate('demo-smb-01', primaryKey, fallbackKey);
    expect(match).not.toBeNull();
    expect(match?.existingInvoiceId).toBe('inv_seed_demo-smb-01_balaji_0418');
  });

  it('parses RFC-4180 quoted CSV registers and detects payables, receivables, and gst filings headers', () => {
    const csv = '\uFEFF"Supplier Name",GSTIN,Invoice No,Date,"Grand Total"\n"Om Cables, Pvt Ltd",07AABCS1429B1ZW,INV-90,18-12-2026,"₹11,800.00"';
    const rows = parseCsvRows(csv);
    expect(rows.length).toBe(2);
    expect(rows[1]![0]).toBe('Om Cables, Pvt Ltd');
    expect(rows[1]![4]).toBe('₹11,800.00');

    expect(detectCsvRegisterKind(rows[0]!)).toBe('payables');
    expect(detectCsvRegisterKind(['Customer Name', 'Invoice No', 'Due Date', 'Receivable Amount'])).toBe('receivables');
    expect(detectCsvRegisterKind(['Return Type', 'Period', 'ARN', 'Output Tax', 'Status'])).toBe('gst_filings');
  });
});
