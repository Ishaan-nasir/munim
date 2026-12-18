/**
 * Feature: Smart Folder & Multi-File "Gap Filler" Modal (`components/FolderGapFillerModal.tsx`)
 * Use Cases:
 * - Lets owner select an entire Downloads/WhatsApp Documents folder (`webkitdirectory`) or batch
 *   of mixed files (PDFs, photos, CSVs, screenshots, junk).
 * - Shows Pass 1 (`gemini-decision-2`, 0 output tokens) filtering + Pass 2 routing
 *   (`gemini-4-helium`, `gemini-4-neon`, `0-LLM BigInt CSV`) and Data Gaps Filled summary.
 */
import { AlertTriangle, CheckCircle2, Filter, FolderSearch, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { type BatchScanResponse, scanBatchFolder } from '../lib/api';

interface FolderGapFillerModalProps {
  open: boolean;
  onClose: () => void;
  onCompleted: (result: BatchScanResponse) => void;
}

export function FolderGapFillerModal({
  open,
  onClose,
  onCompleted,
}: FolderGapFillerModalProps) {
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<BatchScanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);
  const filesRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const runScan = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || scanning) return;
    const files = Array.from(fileList).slice(0, 20);
    setScanning(true);
    setError(null);
    try {
      const res = await scanBatchFolder(files);
      setResult(res);
      onCompleted(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Folder scan failed.');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan folder for missing financial records"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5DEC9] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8EFE9] text-[#14532D]">
              <FolderSearch className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-[#161B17]">
                Smart Folder Gap-Filler
              </h2>
              <p className="text-[11px] text-[#5D574C]">
                Drops non-financial images at 0 tokens · Routes bills, GST, bank alerts &amp; CSVs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#5D574C] hover:bg-[#EAE1D0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="munim-scroll flex-1 space-y-4 overflow-y-auto p-5">
          <input
            ref={(el) => {
              folderRef.current = el;
              if (el) {
                el.setAttribute('webkitdirectory', '');
                el.setAttribute('directory', '');
              }
            }}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void runScan(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={filesRef}
            type="file"
            multiple
            accept=".pdf,.csv,image/jpeg,image/png,image/webp,text/csv"
            className="hidden"
            onChange={(e) => {
              void runScan(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={scanning}
              onClick={() => folderRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#14532D] px-4 py-3 text-xs font-semibold text-[#F5EFE6] transition-colors hover:bg-[#1B5E3A] disabled:opacity-50"
            >
              <FolderSearch className="h-4 w-4" />
              <span>{scanning ? 'Scanning folder…' : 'Pick Folder (up to 20 files)'}</span>
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => filesRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-2xl border border-[#DFD5C2] bg-[#F5EFE6] px-4 py-3 text-xs font-semibold text-[#14532D] transition-colors hover:bg-[#EAE1D0] disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              <span>Select Mixed Files</span>
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-[#F5C6C3] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B3261E]">
              {error}
            </div>
          )}

          {scanning && (
            <div className="rounded-2xl border border-[#E5DEC9] bg-[#F5EFE6] p-4 text-xs text-[#3D4840]">
              Pass 1: Screening mixed files via <strong>gemini-decision-2</strong> (0 output tokens) →
              Pass 2: Extracting kept financial records with <strong>gemini-4-helium</strong> &amp; BigInt math…
            </div>
          )}

          {result && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-[#E5DEC9] bg-[#F5EFE6] p-3 text-center">
                  <div className="tabular-nums text-lg font-bold text-[#161B17]">{result.totalScanned}</div>
                  <div className="text-[11px] text-[#5D574C]">Scanned</div>
                </div>
                <div className="rounded-xl border border-[#E5DEC9] bg-[#F5EFE6] p-3 text-center">
                  <div className="tabular-nums text-lg font-bold text-[#14532D]">{result.importedCount}</div>
                  <div className="text-[11px] text-[#5D574C]">Imported</div>
                </div>
                <div className="rounded-xl border border-[#E5DEC9] bg-[#F5EFE6] p-3 text-center">
                  <div className="tabular-nums text-lg font-bold text-[#6B6559]">
                    {result.ignoredNonFinancialCount}
                  </div>
                  <div className="text-[11px] text-[#5D574C]">Skipped (0 tokens)</div>
                </div>
              </div>

              {result.gapsFilled.length > 0 && (
                <div className="rounded-2xl border border-[#BBF7D0] bg-[#ECFDF5] p-3.5 text-xs">
                  <div className="font-bold text-[#14532D]">Data Gaps Filled</div>
                  <ul className="mt-1 space-y-1 text-[#161B17]">
                    {result.gapsFilled.map((g, i) => (
                      <li key={i} className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                        <span>{g}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-1.5">
                {result.items.map((item, idx) => (
                  <div
                    key={`${item.filename}_${idx}`}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[#E5DEC9] bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#161B17]">{item.filename}</div>
                      <div className="text-[11px] text-[#5D574C]">{item.summary}</div>
                      <div className="font-mono-tabular mt-0.5 text-[10px] text-[#756F63]">
                        {item.category} · {item.modelUsed}
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        item.status === 'FLAGGED'
                          ? 'bg-[#FEF2F2] text-[#B3261E]'
                          : item.status === 'IGNORED'
                            ? 'bg-[#EFE9DC] text-[#6B6559]'
                            : item.status === 'ERROR'
                              ? 'bg-[#FEF2F2] text-[#B3261E]'
                              : 'bg-[#ECFDF5] text-[#15803D]'
                      }`}
                    >
                      {item.status === 'FLAGGED' && <AlertTriangle className="h-2.5 w-2.5" />}
                      {item.status === 'IGNORED' && <Filter className="h-2.5 w-2.5" />}
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
