/**
 * Feature: Pure-Code Line-Item & Grand-Total Arithmetic Check (`checks/arithmetic.ts`)
 * Use Cases:
 * - Verifies `qty × rate == taxableValue`, sum of line items `== subtotal`, and
 *   `subtotal + taxTotal + roundOff == grandTotal` using `BigInt` paise (±₹1 tolerance).
 * - Flags missing, unparseable, or inflated totals immediately without LLM involvement.
 */
import { logCall } from '../config/logger.js';
import { ARITHMETIC_TOLERANCE_PAISE } from '../config/models.js';
import type { CheckResult, ExtractedInvoice } from '../schemas/invoice.js';
import {
  absBigInt,
  formatPaiseINR,
  mulDivRoundHalfUp,
  parseAmountToPaise,
  parseQuantityMilli,
} from './money.js';

export interface ArithmeticOutcome {
  check: CheckResult;
  subtotalPaise: bigint | null;
  taxTotalPaise: bigint;
  grandTotalPaise: bigint | null;
  roundOffPaise: bigint;
}

/**
 * Verifies all invoice line-item and summary arithmetic in exact `BigInt` paise.
 */
export function checkArithmetic(invoice: ExtractedInvoice): ArithmeticOutcome {
  logCall('checkArithmetic', {
    invoiceNumber: invoice.invoiceNumber,
    lineCount: invoice.lineItems.length,
  });

  const subRes = parseAmountToPaise(invoice.subtotalTaxableValue);
  const grandRes = parseAmountToPaise(invoice.grandTotal);

  if (!subRes.ok || !grandRes.ok) {
    return {
      check: {
        check: 'line_and_total_arithmetic',
        pass: false,
        severity: 'HIGH',
        detail: `Unparseable invoice subtotal (${invoice.subtotalTaxableValue}) or grand total (${invoice.grandTotal}).`,
      },
      subtotalPaise: subRes.ok ? subRes.paise : null,
      taxTotalPaise: 0n,
      grandTotalPaise: grandRes.ok ? grandRes.paise : null,
      roundOffPaise: 0n,
    };
  }

  const subtotalPaise = subRes.paise;
  const grandTotalPaise = grandRes.paise;

  // Resolve total tax: prefer explicit taxTotal, else sum CGST + SGST + IGST
  let taxTotalPaise = 0n;
  const explicitTax = parseAmountToPaise(invoice.taxTotal);
  const cgst = parseAmountToPaise(invoice.cgstAmount);
  const sgst = parseAmountToPaise(invoice.sgstAmount);
  const igst = parseAmountToPaise(invoice.igstAmount);
  const summedHeads =
    (cgst.ok ? cgst.paise : 0n) +
    (sgst.ok ? sgst.paise : 0n) +
    (igst.ok ? igst.paise : 0n);

  if (explicitTax.ok) {
    taxTotalPaise = explicitTax.paise;
  } else {
    taxTotalPaise = summedHeads;
  }

  const roundOffRes = parseAmountToPaise(invoice.roundOff);
  const roundOffPaise = roundOffRes.ok ? roundOffRes.paise : 0n;

  const issues: string[] = [];

  // 1. Line item qty * rate == taxableValue, and sum of lines == subtotal
  let lineSumPaise = 0n;
  let sawLineTaxable = false;

  invoice.lineItems.forEach((line, idx) => {
    const lineNum = idx + 1;
    const tvRes = parseAmountToPaise(line.taxableValue);
    if (tvRes.ok) {
      lineSumPaise += tvRes.paise;
      sawLineTaxable = true;
    }

    const qRes = parseQuantityMilli(line.qty);
    const rRes = parseAmountToPaise(line.rate);
    if (qRes.ok && rRes.ok && tvRes.ok) {
      const expectedLinePaise = mulDivRoundHalfUp(qRes.value, rRes.paise, 1000n);
      const diff = absBigInt(expectedLinePaise - tvRes.paise);
      if (diff > ARITHMETIC_TOLERANCE_PAISE) {
        issues.push(
          `Line ${lineNum} (${line.description}): qty×rate = ${formatPaiseINR(expectedLinePaise)}, printed ${formatPaiseINR(tvRes.paise)}`,
        );
      }
    }
  });

  if (sawLineTaxable && invoice.lineItems.length > 0) {
    const subDiff = absBigInt(lineSumPaise - subtotalPaise);
    if (subDiff > ARITHMETIC_TOLERANCE_PAISE) {
      issues.push(
        `Sum of line items (${formatPaiseINR(lineSumPaise)}) != subtotal (${formatPaiseINR(subtotalPaise)})`,
      );
    }
  }

  // 2. If both explicit taxTotal and component heads exist, verify they agree
  if (explicitTax.ok && (cgst.ok || sgst.ok || igst.ok)) {
    const taxHeadDiff = absBigInt(explicitTax.paise - summedHeads);
    if (taxHeadDiff > ARITHMETIC_TOLERANCE_PAISE) {
      issues.push(
        `Tax total (${formatPaiseINR(explicitTax.paise)}) != CGST+SGST+IGST (${formatPaiseINR(summedHeads)})`,
      );
    }
  }

  // 3. subtotal + taxTotal + roundOff == grandTotal (tolerance ±₹1)
  const expectedGrand = subtotalPaise + taxTotalPaise + roundOffPaise;
  const grandDiff = absBigInt(expectedGrand - grandTotalPaise);
  if (grandDiff > ARITHMETIC_TOLERANCE_PAISE) {
    issues.push(
      `Subtotal (${formatPaiseINR(subtotalPaise)}) + Tax (${formatPaiseINR(taxTotalPaise)})${
        roundOffPaise !== 0n ? ` + RoundOff (${formatPaiseINR(roundOffPaise)})` : ''
      } = ${formatPaiseINR(expectedGrand)}, printed Grand Total ${formatPaiseINR(grandTotalPaise)}`,
    );
  }

  if (issues.length > 0) {
    return {
      check: {
        check: 'line_and_total_arithmetic',
        pass: false,
        severity: 'HIGH',
        detail: issues.join(' | '),
      },
      subtotalPaise,
      taxTotalPaise,
      grandTotalPaise,
      roundOffPaise,
    };
  }

  return {
    check: {
      check: 'line_and_total_arithmetic',
      pass: true,
      severity: 'LOW',
      detail: `Verified in integer paise: ${formatPaiseINR(subtotalPaise)} + ${formatPaiseINR(taxTotalPaise)} tax = ${formatPaiseINR(grandTotalPaise)}.`,
    },
    subtotalPaise,
    taxTotalPaise,
    grandTotalPaise,
    roundOffPaise,
  };
}
