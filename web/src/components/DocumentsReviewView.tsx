/**
 * Feature: Editorial Supplier Bill Verification Workbench (`components/DocumentsReviewView.tsx`)
 * Use Cases:
 * - Supports Camera Snap, Smart Folder Gap-Filler (`Scan Folder`), Tally/Zoho CSV Import, and Multi-File Upload.
 * - Shows crisp Risk Verdict Stamp, Rupees at Risk, Bank Debit UTR & Side-by-Side Duplicate Proof,
 *   Hinglish/English grounded explanation, deterministic check list, and explicit Owner Approve/Reject.
 */
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileWarning,
  FolderSearch,
  Landmark,
  Layers,
  Lock,
  Menu,
  MessageSquareText,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { InvoiceRecord, SampleBill } from '../lib/api';
import { HoldConfirmModal } from './micro/HoldConfirmModal';

interface DocumentsReviewViewProps {
  invoices: InvoiceRecord[];
  activeInvoice: InvoiceRecord | null;
  onSelectInvoice: (inv: InvoiceRecord) => void;
  samples: SampleBill[];
  analyzing: boolean;
  batchProgress?: string | null;
  submittingDecision: boolean;
  onUploadFiles: (files: FileList) => Promise<void>;
  onImportCsv?: (file: File) => Promise<void>;
  onOpenFolderScan?: () => void;
  onRunSample: (sampleId: string) => Promise<void>;
  onRunBatchSamples: () => Promise<void>;
  onDecision: (
    decision: 'APPROVED' | 'REJECTED',
    note?: string,
    overrideReason?: string,
  ) => Promise<void>;
  onAskAboutInvoice: (inv: InvoiceRecord) => void;
  onOpenSidebarMobile: () => void;
}

const CHECK_LABELS: Record<string, string> = {
  gstin_checksum: 'GSTIN Format & Check Digit',
  gstin_registry: 'Vendor Memory & GSTN Registry',
  bank_debit_match: 'Bank Account Debit UTR Cross-Check',
  line_and_total_arithmetic: 'Line-Item & Grand Total Math',
  gst_rate_and_split: 'GST Slab & CGST/SGST vs IGST Rules',
  duplicate_invoice: 'FY-Aware Duplicate Invoice Lookup',
  amount_in_words: 'Indian Lakh/Crore Amount-in-Words',
  supplier_amount_anomaly: 'Supplier Historical Range Check',
  date_sanity: 'GST-Era Invoice Date Sanity',
  tds_threshold_advisory: 'TDS Sec 194C / 194J Threshold Advisory',
  document_kind: 'Document Type Guard (PO Decoy)',
  tamper_or_injection_signal: 'Tampering / Prompt-Injection Guard',
};

export function DocumentsReviewView({
  invoices,
  activeInvoice,
  onSelectInvoice,
  samples,
  analyzing,
  batchProgress,
  submittingDecision,
  onUploadFiles,
  onImportCsv,
  onOpenFolderScan,
  onRunSample,
  onRunBatchSamples,
  onDecision,
  onAskAboutInvoice,
  onOpenSidebarMobile,
}: DocumentsReviewViewProps) {
  const [lang, setLang] = useState<'hi' | 'en'>('hi');
  const [note, setNote] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'PENDING_APPROVAL' | 'HIGH'>('ALL');
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [holdAction, setHoldAction] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const csvRef = useRef<HTMLInputElement | null>(null);

  const filtered = invoices.filter((i) => {
    if (filter === 'PENDING_APPROVAL') return i.status === 'PENDING_APPROVAL';
    if (filter === 'HIGH') return i.verdict.tier === 'HIGH';
    return true;
  });

  const duplicateCheck = activeInvoice?.checks.find((c) => c.check === 'duplicate_invoice' && !c.pass);
  const bankDebitCheck = activeInvoice?.checks.find((c) => c.check === 'bank_debit_match' && !c.pass);
  const duplicatePriorId = duplicateCheck?.meta?.existingInvoiceId
    ? String(duplicateCheck.meta.existingInvoiceId)
    : null;
  const duplicatePriorDoc = duplicatePriorId
    ? invoices.find((i) => i.id === duplicatePriorId) ?? null
    : null;

  const isDuplicateFail = Boolean(duplicateCheck);
  const blockedItcPaise = activeInvoice?.exposure?.blockedItcPaise ?? 0;
  const riskPaise = activeInvoice?.exposure?.totalAtRiskPaise ?? 0;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F5F1]">
      <header className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] bg-[#FDFBF7] px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            aria-label="Open menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#DFD5C2] bg-[#F4EFE6] text-[#161B17] hover:bg-[#EAE1D0] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <h1 className="font-display truncate text-xl font-semibold text-[#0F3321]">Bills</h1>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void onUploadFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void onUploadFiles(e.target.files);
              e.target.value = '';
            }}
          />
          {onImportCsv && (
            <input
              ref={csvRef}
              type="file"
              accept=".csv,text/csv,text/comma-separated-values"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setImportingCsv(true);
                  void onImportCsv(file).finally(() => setImportingCsv(false));
                }
                e.target.value = '';
              }}
            />
          )}
          <button
            type="button"
            disabled={analyzing}
            onClick={() => cameraRef.current?.click()}
            title="Snap bill photo"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#DFD5C2] bg-[#F4EFE6] px-2.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-[#EAE1D0] disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Snap</span>
          </button>
          {onOpenFolderScan && (
            <button
              type="button"
              disabled={analyzing}
              onClick={onOpenFolderScan}
              title="Scan folder & filter out non-financial files"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#DFD5C2] bg-[#F4EFE6] px-2.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-[#EAE1D0] disabled:opacity-50"
            >
              <FolderSearch className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Scan Folder</span>
            </button>
          )}
          {onImportCsv && (
            <button
              type="button"
              disabled={analyzing || importingCsv}
              onClick={() => csvRef.current?.click()}
              title="Import Tally or Zoho CSV register"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#DFD5C2] bg-[#F4EFE6] px-2.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-[#EAE1D0] disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{importingCsv ? 'Importing…' : 'CSV'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={analyzing}
            onClick={() => fileRef.current?.click()}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0F3321] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#14532D] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{analyzing ? batchProgress || 'Checking…' : 'Upload'}</span>
          </button>
        </div>
      </header>

      {/* Clean Wrapped Sample Bills Tray */}
      <div className="border-b border-[#E5DEC9] bg-[#FAF6EE] px-4 py-2 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void onRunBatchSamples()}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#14532D]/30 bg-[#E6F2EA] px-3 py-1 text-[11px] font-semibold text-[#0F3321] hover:bg-[#D5EAD9] disabled:opacity-50"
            >
              <Layers className="h-3 w-3" />
              Run 3-bill batch
            </button>
            <button
              type="button"
              onClick={() => setSamplesOpen((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#DFD5C2] bg-white px-3 py-1 text-[11px] font-medium text-[#3D4840] hover:border-[#14532D]"
            >
              <span>Sample bills ({samples.length})</span>
              <ChevronDown
                className={`h-3 w-3 transition-transform ${samplesOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
          <span className="hidden text-[11px] text-[#6B6559] sm:inline">
            Upload any PDF, photo, folder dump, or CSV register to verify before payout
          </span>
        </div>

        <div className={`munim-accordion ${samplesOpen ? 'is-open' : ''}`}>
          <div>
            <div className="mt-2 flex flex-wrap gap-1.5 pt-1">
              {samples.slice(0, 8).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={analyzing}
                  onClick={() => {
                    setSamplesOpen(false);
                    void onRunSample(s.id);
                  }}
                  className="rounded-full border border-[#DFD5C2] bg-white px-2.5 py-1 text-[11px] font-medium text-[#252B26] hover:border-[#14532D] disabled:opacity-50"
                >
                  {s.label || s.title || s.id}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-4 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Bill Ledger List */}
          <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-3.5 lg:col-span-4">
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <span className="text-xs font-bold text-[#161B17]">Bills ({filtered.length})</span>
              <div className="inline-flex rounded-xl bg-[#EFE9DC] p-0.5 text-[11px]">
                {(['ALL', 'PENDING_APPROVAL', 'HIGH'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      filter === f ? 'bg-[#0F3321] text-[#F5EFE6]' : 'text-[#5D574C]'
                    }`}
                  >
                    {f === 'ALL' ? 'All' : f === 'PENDING_APPROVAL' ? 'Pending' : 'High Risk'}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[420px] space-y-1.5 overflow-y-auto lg:max-h-[660px]">
              {filtered.map((inv) => {
                const selected = inv.id === activeInvoice?.id;
                return (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => onSelectInvoice(inv)}
                    className={`flex w-full items-start justify-between gap-2 rounded-2xl border p-3 text-left transition-all ${
                      selected
                        ? 'border-[#0F3321] bg-[#E8F1EB] shadow-2xs'
                        : 'border-[#EAE1D0] bg-white hover:border-[#C9BFA9]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[#161B17]">
                        {inv.supplierName}
                      </div>
                      <div className="font-mono-tabular truncate text-[11px] text-[#6B6559]">
                        #{inv.invoiceNumberRaw} · {inv.status.replace('_APPROVAL', '')}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="tabular-nums text-xs font-bold text-[#161B17]">
                        {inv.grandTotalFormatted}
                      </div>
                      <div
                        className={`text-[10px] font-bold ${
                          inv.verdict.tier === 'HIGH'
                            ? 'text-[#B3261E]'
                            : inv.verdict.tier === 'MEDIUM'
                              ? 'text-[#B45309]'
                              : 'text-[#15803D]'
                        }`}
                      >
                        {inv.verdict.tier}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Verdict Detail Sheet */}
          <div className="lg:col-span-8">
            {!activeInvoice ? (
              <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-8 text-center text-sm text-[#6B6559]">
                Select any bill to inspect its verification report.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7]">
                  {/* Verdict Stamp Header */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
                      activeInvoice.verdict.tier === 'HIGH'
                        ? 'border-[#F5C6C3] bg-[#FEF2F2]'
                        : activeInvoice.verdict.tier === 'MEDIUM'
                          ? 'border-[#FDE68A] bg-[#FFFBEB]'
                          : 'border-[#BBF7D0] bg-[#ECFDF5]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {activeInvoice.verdict.tier === 'HIGH' ? (
                        <ShieldAlert className="h-6 w-6 shrink-0 text-[#B3261E]" />
                      ) : activeInvoice.verdict.tier === 'MEDIUM' ? (
                        <FileWarning className="h-6 w-6 shrink-0 text-[#B45309]" />
                      ) : (
                        <ShieldCheck className="h-6 w-6 shrink-0 text-[#15803D]" />
                      )}
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#5D574C]">
                          {activeInvoice.verdict.tier} RISK · SCORE {activeInvoice.verdict.score}/100
                        </div>
                        <div className="text-base font-bold text-[#161B17]">
                          {activeInvoice.status === 'APPROVED'
                            ? 'Approved — recorded in ledger'
                            : activeInvoice.status === 'REJECTED'
                              ? 'Rejected — payment held'
                              : activeInvoice.verdict.tier === 'HIGH'
                                ? 'Hold payment — compliance or fraud flag'
                                : activeInvoice.verdict.tier === 'MEDIUM'
                                  ? 'Review caution before releasing payout'
                                  : 'All checks passed — Ready to approve'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onAskAboutInvoice(activeInvoice)}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0F3321] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#14532D]"
                    >
                      <MessageSquareText className="h-3.5 w-3.5" />
                      Ask Munim
                    </button>
                  </div>

                  {/* Exposure Strip */}
                  <div className="grid grid-cols-3 gap-2 border-b border-[#EAE1D0] bg-[#FAF6EE] px-5 py-3">
                    <div>
                      <div className="text-[11px] font-semibold text-[#6B6559]">
                        Rupees at Risk
                      </div>
                      <div
                        className={`tabular-nums text-sm font-bold ${
                          riskPaise > 0 ? 'text-[#B3261E]' : 'text-[#15803D]'
                        }`}
                      >
                        {activeInvoice.exposure?.totalAtRiskFormatted ?? '₹0'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-[#6B6559]">
                        Blocked ITC
                      </div>
                      <div
                        className={`tabular-nums text-sm font-bold ${
                          blockedItcPaise > 0 ? 'text-[#B3261E]' : 'text-[#5D574C]'
                        }`}
                      >
                        {activeInvoice.exposure?.blockedItcFormatted ?? '₹0'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-[#6B6559]">
                        Eligible ITC
                      </div>
                      <div className="tabular-nums text-sm font-bold text-[#15803D]">
                        {activeInvoice.exposure?.eligibleItcFormatted ?? '₹0'}
                      </div>
                    </div>
                  </div>

                  {/* Bank Debit UTR Alert Banner */}
                  {bankDebitCheck && (
                    <div className="flex items-start gap-2.5 border-b border-[#F5C6C3] bg-[#FFF5F5] px-5 py-3 text-xs">
                      <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-[#B3261E]" />
                      <div>
                        <div className="font-bold text-[#B3261E]">Bank Alert UTR Conflict Detected</div>
                        <div className="mt-0.5 text-[#3D4840]">{bankDebitCheck.detail}</div>
                      </div>
                    </div>
                  )}

                  {/* Side-by-Side Duplicate Proof */}
                  {isDuplicateFail && (
                    <div className="border-b border-[#F5C6C3] bg-[#FFF5F5] px-5 py-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#B3261E]">
                        Side-by-Side Duplicate Proof (Ledger Match)
                      </div>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="rounded-xl border border-[#F5C6C3] bg-white p-2.5 text-xs">
                          <div className="font-semibold text-[#B3261E]">New Upload (Holding)</div>
                          <div className="mt-1 font-medium">{activeInvoice.supplierName}</div>
                          <div className="font-mono-tabular text-[#5D574C]">
                            #{activeInvoice.invoiceNumberRaw} · {activeInvoice.grandTotalFormatted}
                          </div>
                        </div>
                        <div className="rounded-xl border border-[#BBF7D0] bg-white p-2.5 text-xs">
                          <div className="font-semibold text-[#15803D]">
                            Prior Record ({duplicatePriorDoc?.status ?? 'APPROVED'})
                          </div>
                          <div className="mt-1 font-medium">
                            {duplicatePriorDoc?.supplierName ?? activeInvoice.supplierName}
                          </div>
                          <div className="font-mono-tabular text-[#5D574C]">
                            #{duplicatePriorDoc?.invoiceNumberRaw ?? activeInvoice.invoiceNumberRaw} ·{' '}
                            {duplicatePriorDoc?.invoiceDate ?? 'Prior bill'} ·{' '}
                            {duplicatePriorDoc?.grandTotalFormatted ?? activeInvoice.grandTotalFormatted}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Grounded Hinglish / English Explanation */}
                  <div className="border-b border-[#EAE1D0] px-5 py-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F3321]">
                        Munim Explanation (numerals verified against code)
                      </span>
                      <div className="inline-flex rounded-lg border border-[#DFD5C2] bg-[#F4EFE6] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setLang('hi')}
                          className={`rounded-md px-2.5 py-0.5 font-medium ${
                            lang === 'hi' ? 'bg-[#0F3321] text-[#F5EFE6]' : 'text-[#5D574C]'
                          }`}
                        >
                          Hinglish
                        </button>
                        <button
                          type="button"
                          onClick={() => setLang('en')}
                          className={`rounded-md px-2.5 py-0.5 font-medium ${
                            lang === 'en' ? 'bg-[#0F3321] text-[#F5EFE6]' : 'text-[#5D574C]'
                          }`}
                        >
                          English
                        </button>
                      </div>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-[#161B17]">
                      {lang === 'hi' ? activeInvoice.explanation.hi : activeInvoice.explanation.en}
                    </p>
                  </div>

                  {/* Invoice Metadata + Compact Table */}
                  <div className="border-b border-[#EAE1D0] px-5 py-4">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <div className="text-[11px] text-[#6B6559]">Supplier</div>
                        <div className="text-xs font-semibold text-[#161B17]">
                          {activeInvoice.supplierName}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#6B6559]">Supplier GSTIN</div>
                        <div className="font-mono-tabular text-xs font-medium text-[#161B17]">
                          {activeInvoice.supplierGstin || 'Unregistered'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#6B6559]">Invoice No.</div>
                        <div className="font-mono-tabular text-xs font-medium text-[#161B17]">
                          {activeInvoice.invoiceNumberRaw}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#6B6559]">Grand Total</div>
                        <div className="tabular-nums text-sm font-bold text-[#0F3321]">
                          {activeInvoice.grandTotalFormatted}
                        </div>
                      </div>
                    </div>

                    {activeInvoice.extracted.lineItems.length > 0 && (
                      <div className="mt-3 overflow-x-auto rounded-2xl border border-[#EAE1D0] bg-[#FAF6EE]">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#DFD5C2] text-[#6B6559]">
                              <th className="px-3 py-2 font-medium">Item</th>
                              <th className="hidden px-3 py-2 font-medium sm:table-cell">HSN</th>
                              <th className="px-3 py-2 text-right font-medium">Qty</th>
                              <th className="px-3 py-2 text-right font-medium">Rate</th>
                              <th className="px-3 py-2 text-right font-medium">Taxable</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EAE1D0]">
                            {activeInvoice.extracted.lineItems.map((line, idx) => (
                              <tr key={`${line.description}_${idx}`}>
                                <td className="px-3 py-2 font-medium text-[#161B17]">
                                  {line.description}
                                </td>
                                <td className="font-mono-tabular hidden px-3 py-2 text-[#6B6559] sm:table-cell">
                                  {line.hsnSac || '—'}
                                </td>
                                <td className="tabular-nums whitespace-nowrap px-3 py-2 text-right">
                                  {line.qty || '—'}
                                </td>
                                <td className="tabular-nums whitespace-nowrap px-3 py-2 text-right">
                                  {line.rate || '—'}
                                </td>
                                <td className="tabular-nums whitespace-nowrap px-3 py-2 text-right font-semibold">
                                  {line.taxableValue || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Verification Check List */}
                  <div className="px-5 py-4">
                    <h3 className="text-xs font-bold text-[#3D4840]">Verification Checks</h3>
                    <ul className="mt-2.5 divide-y divide-[#EAE1D0] rounded-2xl border border-[#DFD5C2] bg-white">
                      {activeInvoice.checks.map((c) => (
                        <li
                          key={c.check}
                          className={`flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs ${
                            !c.pass ? 'bg-[#FEF2F2]/70' : ''
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {c.pass ? (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                            ) : c.severity === 'HIGH' ? (
                              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B3261E]" />
                            ) : (
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                            )}
                            <div>
                              <div className="font-semibold text-[#161B17]">
                                {CHECK_LABELS[c.check] || c.check}
                              </div>
                              <div className="mt-0.5 text-[#5D574C]">{c.detail}</div>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 font-mono-tabular text-[11px] font-bold ${
                              c.pass
                                ? 'text-[#15803D]'
                                : c.severity === 'HIGH'
                                  ? 'text-[#B3261E]'
                                  : 'text-[#B45309]'
                            }`}
                          >
                            {c.pass ? 'PASS' : 'FAIL'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Human-in-the-Loop Approve / Reject Gate */}
                <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-4">
                  {activeInvoice.status !== 'PENDING_APPROVAL' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <Lock className="h-4 w-4 text-[#14532D]" />
                        <span className="font-bold text-[#161B17]">
                          Owner decision recorded: {activeInvoice.status}
                        </span>
                        {activeInvoice.decisionNote && (
                          <span className="text-[#5D574C]">({activeInvoice.decisionNote})</span>
                        )}
                      </div>
                      <span className="font-mono-tabular text-[#6B6559]">{activeInvoice.id}</span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-[#161B17]">
                        Explicit owner approval required — Munim never pays automatically
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Optional audit note (e.g. Verified with supplier)"
                          className="rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-xs focus:border-[#14532D] focus:outline-none"
                        />
                        {isDuplicateFail && (
                          <input
                            type="text"
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            placeholder="Required only if overriding duplicate to Approve"
                            className="rounded-xl border border-[#F5C6C3] bg-white px-3 py-2 text-xs focus:border-[#B3261E] focus:outline-none"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={submittingDecision}
                          onClick={() => setHoldAction('REJECTED')}
                          className="munim-press inline-flex items-center gap-1.5 rounded-full bg-[#B3261E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#961F18] disabled:opacity-50"
                        >
                          <XCircle className="h-4 w-4" />
                          Reject bill
                        </button>
                        <button
                          type="button"
                          disabled={
                            submittingDecision ||
                            (isDuplicateFail && overrideReason.trim().length < 5)
                          }
                          onClick={() => setHoldAction('APPROVED')}
                          className="munim-press inline-flex items-center gap-1.5 rounded-full bg-[#0F3321] px-4 py-2 text-xs font-semibold text-[#F5EFE6] hover:bg-[#14532D] disabled:opacity-45"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Approve to pay
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <HoldConfirmModal
        open={Boolean(holdAction && activeInvoice)}
        variant={holdAction === 'REJECTED' ? 'red' : 'green'}
        title={holdAction === 'REJECTED' ? 'Reject & Hold Bill?' : 'Approve Bill for Payout?'}
        description={
          activeInvoice
            ? holdAction === 'REJECTED'
              ? `Press and hold to reject ${activeInvoice.supplierName} #${activeInvoice.invoiceNumberRaw} (${activeInvoice.grandTotalFormatted}) and block payout.`
              : `Press and hold to approve ${activeInvoice.supplierName} #${activeInvoice.invoiceNumberRaw} (${activeInvoice.grandTotalFormatted}) into your payment ledger.`
            : ''
        }
        holdLabel={holdAction === 'REJECTED' ? 'Hold to Reject Bill' : 'Hold to Approve'}
        onClose={() => setHoldAction(null)}
        onConfirm={async () => {
          if (!holdAction) return;
          const decision = holdAction;
          setHoldAction(null);
          await onDecision(decision, note, overrideReason);
        }}
      />
    </div>
  );
}
