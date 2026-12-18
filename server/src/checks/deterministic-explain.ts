/**
 * Feature: Pure-Code Bilingual Explanation Fallback (`checks/deterministic-explain.ts`)
 * Use Cases:
 * - Guarantees [ADR-003]: if Gemini explanation generation hits 503/429 or fails `numeralGuard`,
 *   this module renders accurate, natural Hinglish (`hi`) and English (`en`) explanations in <1ms
 *   using strictly verified numbers and check details.
 */
import { logCall } from '../config/logger.js';
import type {
  CheckResult,
  DocumentFamily,
  ExplanationPayload,
  ExtractedInvoice,
  RiskVerdict,
} from '../schemas/invoice.js';

/**
 * Generates deterministic Hinglish + English explanations directly from verified check outputs.
 */
export function renderDeterministicExplanation(
  invoice: ExtractedInvoice,
  docFamily: DocumentFamily,
  grandTotalFormatted: string,
  checks: readonly CheckResult[],
  verdict: RiskVerdict,
): ExplanationPayload {
  logCall('renderDeterministicExplanation', {
    invoiceNumber: invoice.invoiceNumber,
    tier: verdict.tier,
  });

  const failed = checks.filter((c) => !c.pass);

  if (verdict.tier === 'LOW' && failed.length === 0) {
    return {
      hi: `${invoice.supplierName} ka bill #${invoice.invoiceNumber} (${grandTotalFormatted}) bilkul sahi lag raha hai. Sabhi 6 code checks pass ho gaye — GSTIN, calculation aur duplicate check clear hai. Aap Approve daba kar aage badh sakte hain.`,
      en: `Bill #${invoice.invoiceNumber} from ${invoice.supplierName} for ${grandTotalFormatted} passed all deterministic checks (GSTIN checksum, arithmetic, GST split, words, duplicate, and history). Safe for your approval.`,
      source: 'template_fallback',
      numeralGuardOk: true,
    };
  }

  const enReasons = failed.map((c) => c.detail);
  const hiBullets: string[] = [];

  for (const c of failed) {
    if (c.check === 'gstin_checksum') {
      const actual = c.meta?.actualCheck;
      const expected = c.meta?.expectedCheck;
      if (actual && expected) {
        hiBullets.push(
          `GSTIN galat hai (check letter '${actual}' likha hai, sahi '${expected}' hona chahiye)`,
        );
      } else {
        hiBullets.push('Supplier GSTIN format ya checksum valid nahi hai');
      }
    } else if (c.check === 'duplicate_invoice') {
      hiBullets.push(`ye bill #${invoice.invoiceNumber} pehle se record mein maujood hai (duplicate)`);
    } else if (c.check === 'line_and_total_arithmetic') {
      hiBullets.push('bill ke line items ya grand total ka hisaab match nahi ho raha');
    } else if (c.check === 'gst_rate_and_split') {
      hiBullets.push('GST rate slab ya CGST/SGST vs IGST split galat hai');
    } else if (c.check === 'amount_in_words') {
      hiBullets.push('shabdon mein likhi rakam grand total se match nahi karti');
    } else if (c.check === 'supplier_amount_anomaly') {
      hiBullets.push(`rakam (${grandTotalFormatted}) is supplier ke pichle bills se kaafi zyada hai`);
    } else if (c.check === 'document_kind') {
      hiBullets.push('ye Tax Invoice nahi balki Purchase Order / non-payable document hai');
    } else {
      hiBullets.push(c.detail);
    }
  }

  if (docFamily === 'purchase_order' && !failed.some((c) => c.check === 'document_kind')) {
    hiBullets.push('ye Purchase Order hai, final payment bill nahi');
  }

  const hiPrefix =
    verdict.tier === 'HIGH'
      ? `Rukiye, ${invoice.supplierName} ka bill #${invoice.invoiceNumber} (${grandTotalFormatted}) abhi pay mat kijiye`
      : `Dhyaan dein, ${invoice.supplierName} ke bill #${invoice.invoiceNumber} (${grandTotalFormatted}) mein ek warning hai`;

  const enPrefix =
    verdict.tier === 'HIGH'
      ? `Hold payment on ${invoice.supplierName} bill #${invoice.invoiceNumber} (${grandTotalFormatted}) — HIGH RISK:`
      : `Review ${invoice.supplierName} bill #${invoice.invoiceNumber} (${grandTotalFormatted}) before paying — MEDIUM RISK:`;

  return {
    hi: `${hiPrefix} — ${hiBullets.join('; ')}.`,
    en: `${enPrefix} ${enReasons.join('; ')}.`,
    source: 'template_fallback',
    numeralGuardOk: true,
  };
}
