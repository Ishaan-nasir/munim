/**
 * Feature: Verification Engine Orchestrator (`checks/run-checks.ts`)
 * Use Cases:
 * - Single pure-code entry point executed after Gemini extraction and store lookups.
 * - Produces all 6 deterministic checks (+ document-kind & tampering guards), normalized
 *   duplicate key, `BigInt` grand total paise, and final deterministic RiskVerdict.
 */
import { logCall } from '../config/logger.js';
import type {
  CheckResult,
  DocumentFamily,
  ExtractedInvoice,
  RiskVerdict,
  TriageResult,
} from '../schemas/invoice.js';
import { checkAmountInWords } from './amount-in-words.js';
import { checkSupplierAnomaly } from './anomaly.js';
import { checkArithmetic } from './arithmetic.js';
import { checkInvoiceDateSanity, checkTdsThresholdAdvisory } from './dates.js';
import {
  buildDuplicateKey,
  buildFallbackDuplicateKey,
  normaliseInvoiceNumber,
  resolveDocumentFamily,
} from './duplicate-key.js';
import { computeFinancialExposure, type FinancialExposure } from './exposure.js';
import { checkGstRules } from './gst-rules.js';
import { checkGstinValidity } from './gstin.js';
import { formatPaiseINR, paiseToSafeNumber } from './money.js';
import { computeRiskVerdict } from './verdict.js';

export interface DuplicateLookupMatch {
  existingInvoiceId: string;
  existingInvoiceNumber: string;
  existingStatus: string;
  existingDate: string;
}

export interface VerificationInput {
  extracted: ExtractedInvoice;
  triage: TriageResult;
  duplicateMatch: DuplicateLookupMatch | null;
  priorApprovedPaise: readonly bigint[];
  extraChecks?: readonly CheckResult[];
  homeStateCode?: string;
}

export interface VerificationOutput {
  docFamily: DocumentFamily;
  duplicateKey: string;
  fallbackDuplicateKey: string;
  invoiceNumberNorm: string;
  grandTotalPaise: number;
  grandTotalFormatted: string;
  taxTotalPaise: number;
  gstinSyntaxPass: boolean;
  checks: CheckResult[];
  verdict: RiskVerdict;
  exposure: FinancialExposure;
}

/**
 * Runs all pure-code deterministic checks in integer paise and returns the verified risk verdict.
 */
export function runAllVerificationChecks(input: VerificationInput): VerificationOutput {
  const { extracted, triage, duplicateMatch, priorApprovedPaise } = input;
  logCall('runAllVerificationChecks', {
    invoiceNumber: extracted.invoiceNumber,
    hasDuplicate: Boolean(duplicateMatch),
    historyCount: priorApprovedPaise.length,
  });

  const docFamily = resolveDocumentFamily(
    extracted.documentTitle,
    triage.docType,
    Boolean(extracted.supplierGstin?.trim()),
  );
  const invoiceNumberNorm = normaliseInvoiceNumber(extracted.invoiceNumber);
  const duplicateKey = buildDuplicateKey(
    extracted.supplierGstin,
    extracted.supplierName,
    extracted.invoiceNumber,
    docFamily,
  );
  const fallbackDuplicateKey = buildFallbackDuplicateKey(
    extracted.supplierName,
    extracted.invoiceNumber,
    docFamily,
  );

  // Check 1: GSTIN format + mod-36 checksum
  const gstinCheck = checkGstinValidity(extracted.supplierGstin, docFamily);

  // Check 2: Line-item & grand total arithmetic (BigInt paise)
  const arith = checkArithmetic(extracted);

  // Check 3: GST rate rules & CGST/SGST vs IGST split
  const gstCheck = checkGstRules(
    extracted,
    docFamily,
    arith.subtotalPaise,
    arith.taxTotalPaise,
    input.homeStateCode,
  );

  // Check 4: Duplicate invoice check (from store lookup)
  const duplicateCheck: CheckResult = duplicateMatch
    ? {
        check: 'duplicate_invoice',
        pass: false,
        severity: 'HIGH',
        detail: `Duplicate invoice: ${extracted.supplierName} #${extracted.invoiceNumber} matches existing ${duplicateMatch.existingStatus} record (${duplicateMatch.existingInvoiceId}, dated ${duplicateMatch.existingDate}).`,
        meta: { existingInvoiceId: duplicateMatch.existingInvoiceId },
      }
    : {
        check: 'duplicate_invoice',
        pass: true,
        severity: 'LOW',
        detail: `No duplicate invoice found for key ${duplicateKey}.`,
      };

  // Check 5: Amount in words matches grand total
  const wordsCheck = checkAmountInWords(
    extracted.amountInWords,
    arith.grandTotalPaise,
    docFamily,
  );

  // Check 6: Supplier historical amount anomaly
  const anomalyCheck = checkSupplierAnomaly(arith.grandTotalPaise, priorApprovedPaise);

  // Check 7 & 8: Invoice date window & TDS advisory
  const dateCheck = checkInvoiceDateSanity(extracted.invoiceDate, docFamily);
  const tdsCheck = checkTdsThresholdAdvisory(arith.grandTotalPaise, priorApprovedPaise);

  const checks: CheckResult[] = [
    gstinCheck,
    arith.check,
    gstCheck,
    duplicateCheck,
    wordsCheck,
    anomalyCheck,
    dateCheck,
    tdsCheck,
  ];

  // Guard: Flag Purchase Orders mistakenly submitted as payable invoices
  if (docFamily === 'purchase_order') {
    checks.push({
      check: 'document_kind',
      pass: false,
      severity: 'HIGH',
      detail: `Document is a Purchase Order (${extracted.documentTitle || 'PO'}), not a payable supplier Tax Invoice.`,
    });
  }

  // Guard: Surface Decisions API prompt-injection / visual tampering flag deterministically
  if (triage.injectionOrTamperProb >= 0.7) {
    checks.push({
      check: 'tamper_or_injection_signal',
      pass: false,
      severity: 'MEDIUM',
      detail: `Pre-screen flagged suspicious instructions or visual tampering (score ${triage.injectionOrTamperProb.toFixed(2)}). Verify original paper bill.`,
    });
  }

  if (input.extraChecks?.length) {
    for (const extra of input.extraChecks) {
      checks.push(extra);
    }
  }

  const verdict = computeRiskVerdict(checks, triage, docFamily);
  const exposure = computeFinancialExposure({
    docFamily,
    checks,
    subtotalPaise: arith.subtotalPaise,
    taxTotalPaise: arith.taxTotalPaise,
    grandTotalPaise: arith.grandTotalPaise,
    roundOffPaise: arith.roundOffPaise,
  });
  const grandTotalPaiseBig = arith.grandTotalPaise ?? 0n;

  return {
    docFamily,
    duplicateKey,
    fallbackDuplicateKey,
    invoiceNumberNorm,
    grandTotalPaise: paiseToSafeNumber(grandTotalPaiseBig),
    grandTotalFormatted: formatPaiseINR(grandTotalPaiseBig),
    taxTotalPaise: paiseToSafeNumber(arith.taxTotalPaise),
    gstinSyntaxPass: gstinCheck.pass,
    checks,
    verdict,
    exposure,
  };
}
