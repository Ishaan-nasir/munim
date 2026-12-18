/**
 * Feature: Bill Photo / PDF Capture & Demo Bill Selector (`web/src/components/BillCapture.tsx`)
 * Use Cases:
 * - Lets SMB owners upload or snap a supplier bill photo (JPEG/PNG/WEBP) or PDF.
 * - Provides clearly labeled synthetic sample bills (starting with the 60s GSTIN + duplicate trap)
 *   for instant live testing without hunting for test files.
 */
import { Camera, FileText, Loader2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { SampleBill } from '../lib/api';

interface BillCaptureProps {
  samples: SampleBill[];
  analyzing: boolean;
  activeSampleId: string | null;
  onAnalyzeFile: (file: File) => void;
  onAnalyzeSample: (sampleId: string) => void;
}

/**
 * Renders file drop/camera upload and labeled synthetic demo bill controls.
 */
export function BillCapture({
  samples,
  analyzing,
  activeSampleId,
  onAnalyzeFile,
  onAnalyzeSample,
}: BillCaptureProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setSelectedFile(file);
    onAnalyzeFile(file);
  };

  return (
    <section className="rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#141413]">Check a supplier bill</h2>
          <p className="mt-0.5 text-sm text-[#5C5A54]">
            Snap a GST invoice, kacha bill, or PDF up to 10 MB.
          </p>
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        className={`mt-3.5 rounded-md border border-dashed p-4 text-center transition-colors ${
          dragActive
            ? 'border-[#1D4ED8] bg-[#EFF6FF]/50'
            : 'border-[#CFCBC2] bg-[#FAFAF7]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          capture="environment"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />

        <div className="flex flex-col items-center gap-2">
          {analyzing ? (
            <Loader2 className="h-5 w-5 animate-spin text-[#1D4ED8]" />
          ) : (
            <Upload className="h-5 w-5 text-[#5C5A54]" />
          )}
          <div className="text-sm font-medium text-[#141413]">
            {analyzing
              ? 'Reading bill and verifying math...'
              : selectedFile
                ? selectedFile.name
                : 'Drop bill file here or choose from device'}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              disabled={analyzing}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#141413] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2B2B29] disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5" />
              {analyzing ? 'Checking bill...' : 'Upload bill'}
            </button>
          </div>
        </div>
      </div>

      {samples.length > 0 && (
        <div className="mt-4 border-t border-[#EEECE6] pt-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#5C5A54]">
              Synthetic sample bills (labelled demo)
            </span>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-1.5">
            {samples.slice(0, 6).map((sample) => {
              const isSelected = activeSampleId === sample.id;
              return (
                <button
                  key={sample.id}
                  type="button"
                  disabled={analyzing}
                  onClick={() => onAnalyzeSample(sample.id)}
                  className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors disabled:opacity-50 ${
                    isSelected
                      ? 'border-[#1D4ED8] bg-[#EFF6FF]/60 text-[#141413]'
                      : 'border-[#E5E2DA] bg-[#FAFAF7] text-[#141413] hover:bg-[#F2F0E9]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[#5C5A54]" />
                    <span className="truncate font-medium">{sample.label}</span>
                  </span>
                  <span
                    className={`shrink-0 font-mono-tabular text-[11px] font-semibold ${
                      sample.expectedVerdict === 'HIGH'
                        ? 'text-[#C2352B]'
                        : sample.expectedVerdict === 'MEDIUM'
                          ? 'text-[#B45309]'
                          : 'text-[#15803D]'
                    }`}
                  >
                    {sample.expectedVerdict}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
