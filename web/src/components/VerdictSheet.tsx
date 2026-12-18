/**
 * Feature: Deterministic Verdict & Check Evidence Sheet (`web/src/components/VerdictSheet.tsx`)
 * Use Cases:
 * - Pairs the risk verdict (`HIGH`, `MEDIUM`, `LOW`) directly with Hinglish/English summary
 *   and all 6 pure-code verification checks (`{ check, pass, severity, detail }`).
 * - Groups invoice figures in tabular monospace so owners can audit every rupee at a glance.
 */
import { AlertTriangle, CheckCircle2, ChevronDown, ShieldCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { InvoiceRecord } from '../lib/api';

interface VerdictSheetProps {
  invoice: InvoiceRecord | null;
}

const CHECK_LABELS: Record<string, string> = {
  gstin_checksum: 'GSTIN format & mod-36 checksum',
  line_and_total_arithmetic: 'Line-item & grand total (integer paise)',
  gst_rate_and_split: 'GST slab & CGST/SGST vs IGST split',
  duplicate_invoice: 'Duplicate invoice lookup',
  amount_in_words: 'Amount in words (Indian lakh/crore)',
  supplier_amount_anomaly: 'Supplier historical amount range',
  document_kind: 'Payable invoice vs PO check',
  tamper_or_injection_signal: 'Document tamper / injection screen',
};

/**
 * Renders the main verification ledger sheet for the selected invoice.
 */
export function VerdictSheet({ invoice }: VerdictSheetProps) {
  const [lang, setLang] = useState<'hi' | 'en'>('hi');
  const [showAuditMeta, setShowAuditMeta] = useState(false);

  if (!invoice) {
    return (
      <section className="rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] p-6 sm:p-8">
        <h2 className="text-lg font-semibold text-[#141413]">Waiting for a bill</h2>
        <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-[#5C5A54]">
          Upload a supplier bill or select{' '}
          <strong className="font-semibold text-[#141413]">60s Demo Trap: Bad GSTIN + Duplicate</strong>{' '}
          on the left to run Gemini extraction and all six code checks in integer paise.
        </p>
      </section>
    );
  }

  const tier = invoice.verdict.tier;
  const bannerStyle =
    tier === 'HIGH'
      ? 'border-[#F1C4C0] bg-[#FEF2F2] text-[#991B1B]'
      : tier === 'MEDIUM'
        ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
        : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]';

  const headingText =
    tier === 'HIGH'
      ? 'Hold payment — High risk detected'
      : tier === 'MEDIUM'
        ? 'Review before paying — Caution'
        : 'Checks passed — Low risk';

  return (
    <section className="rounded-lg border border-[#E5E2DA] bg-[#FFFFFF]">
      {/* Verdict Header */}
      <div className={`rounded-t-lg border-b px-5 py-4 ${bannerStyle}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {tier === 'HIGH' ? (
              <XCircle className="h-5 w-5 shrink-0 text-[#C2352B]" />
            ) : tier === 'MEDIUM' ? (
              <AlertTriangle className="h-5 w-5 shrink-0 text-[#B45309]" />
            ) : (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[#15803D]" />
            )}
            <div>
              <h2 className="text-base font-bold tracking-tight">{headingText}</h2>
              <p className="text-xs opacity-90">{invoice.verdict.summary}</p>
            </div>
          </div>

          <span className="font-mono-tabular rounded border border-current/25 bg-white/75 px-2.5 py-1 text-xs font-semibold">
            {tier} RISK · {invoice.verdict.score}/100
          </span>
        </div>
      </div>

      {/* Grounded Bilingual Explanation */}
      <div className="border-b border-[#EEECE6] px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C5A54]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#1D4ED8]" />
            Explanation ({invoice.explanation.numeralGuardOk ? 'numerals code-verified' : 'template'})
          </span>

          <div className="inline-flex rounded border border-[#E5E2DA] bg-[#FAFAF7] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setLang('hi')}
              className={`rounded px-2.5 py-0.5 font-medium transition-colors ${
                lang === 'hi' ? 'bg-[#FFFFFF] text-[#141413] shadow-xs' : 'text-[#5C5A54]'
              }`}
            >
              Hinglish
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`rounded px-2.5 py-0.5 font-medium transition-colors ${
                lang === 'en' ? 'bg-[#FFFFFF] text-[#141413] shadow-xs' : 'text-[#5C5A54]'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-[#141413]">
          {lang === 'hi' ? invoice.explanation.hi : invoice.explanation.en}
        </p>
      </div>

      {/* Extracted Invoice Ledger Summary */}
      <div className="border-b border-[#EEECE6] px-5 py-4">
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-1">
            <div className="text-xs text-[#5C5A54]">Supplier</div>
            <div className="mt-0.5 text-sm font-semibold text-[#141413]">
              {invoice.supplierName}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5C5A54]">Supplier GSTIN</div>
            <div className="font-mono-tabular mt-0.5 text-sm font-medium text-[#141413]">
              {invoice.supplierGstin || 'Not printed'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5C5A54]">Invoice number</div>
            <div className="font-mono-tabular mt-0.5 text-sm font-medium text-[#141413]">
              {invoice.invoiceNumberRaw}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#5C5A54]">Grand total</div>
            <div className="font-mono-tabular mt-0.5 text-base font-bold text-[#141413]">
              {invoice.grandTotalFormatted}
            </div>
          </div>
        </div>

        {invoice.extracted.lineItems.length > 0 && (
          <div className="mt-3.5 overflow-x-auto rounded border border-[#EEECE6] bg-[#FAFAF7]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5E2DA] text-[#5C5A54]">
                  <th className="px-2 py-2 font-medium sm:px-3">Item</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">HSN</th>
                  <th className="px-2 py-2 text-right font-medium sm:px-3">Qty</th>
                  <th className="px-2 py-2 text-right font-medium sm:px-3">Rate</th>
                  <th className="px-2 py-2 text-right font-medium sm:px-3">Taxable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEECE6]">
                {invoice.extracted.lineItems.map((line, i) => (
                  <tr key={`${line.description}_${i}`}>
                    <td className="px-2 py-2 font-medium text-[#141413] sm:px-3">{line.description}</td>
                    <td className="font-mono-tabular hidden px-3 py-2 text-[#5C5A54] sm:table-cell">
                      {line.hsnSac || '—'}
                    </td>
                    <td className="font-mono-tabular whitespace-nowrap px-2 py-2 text-right text-[#141413] sm:px-3">
                      {line.qty || '—'}
                    </td>
                    <td className="font-mono-tabular whitespace-nowrap px-2 py-2 text-right text-[#141413] sm:px-3">
                      {line.rate || '—'}
                    </td>
                    <td className="font-mono-tabular whitespace-nowrap px-2 py-2 text-right font-medium text-[#141413] sm:px-3">
                      {line.taxableValue || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Deterministic Pure-Code Checks */}
      <div className="px-5 py-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#141413]">
            Deterministic code checks (integer paise)
          </h3>
          <span className="text-xs text-[#5C5A54]">Zero LLM math</span>
        </div>

        <ul className="mt-3 divide-y divide-[#EEECE6] rounded-md border border-[#E5E2DA]">
          {invoice.checks.map((c) => (
            <li
              key={c.check}
              className={`flex items-start justify-between gap-3 px-3.5 py-2.5 text-sm ${
                !c.pass ? 'bg-[#FEF2F2]/60' : 'bg-[#FFFFFF]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {c.pass ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                ) : c.severity === 'HIGH' ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C2352B]" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                )}
                <div>
                  <div className="font-medium text-[#141413]">
                    {CHECK_LABELS[c.check] || c.check}
                  </div>
                  <div className="mt-0.5 text-xs leading-relaxed text-[#5C5A54]">{c.detail}</div>
                </div>
              </div>
              <span
                className={`font-mono-tabular shrink-0 text-xs font-semibold ${
                  c.pass
                    ? 'text-[#15803D]'
                    : c.severity === 'HIGH'
                      ? 'text-[#C2352B]'
                      : 'text-[#B45309]'
                }`}
              >
                {c.pass ? 'PASS' : `FAIL (${c.severity})`}
              </span>
            </li>
          ))}
        </ul>

        {/* Collapsible Gemini Pipeline Provenance */}
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowAuditMeta((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#5C5A54] hover:text-[#141413]"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showAuditMeta ? 'rotate-180' : ''}`}
            />
            Pipeline audit metadata
          </button>
          {showAuditMeta && (
            <div className="font-mono-tabular mt-2 rounded border border-[#E5E2DA] bg-[#FAFAF7] p-3 text-xs text-[#5C5A54]">
              <div>
                Triage ({invoice.triage.mode}): docType={invoice.triage.docType}, legibility=
                {invoice.triage.legibilityScore.toFixed(1)}/3, handwritten=
                {String(invoice.triage.isHandwritten)}, injectionProb=
                {invoice.triage.injectionOrTamperProb.toFixed(2)}
              </div>
              <div className="mt-1">
                Extraction: {invoice.extractionMeta.modelUsed} (escalated=
                {String(invoice.extractionMeta.escalated)}, {invoice.extractionMeta.durationMs}ms) ·
                Explain: {invoice.explanation.source}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
