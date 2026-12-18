/**
 * Feature: Munim Main Application Workspace (`web/src/App.tsx`)
 * Use Cases:
 * - Coordinates bill capture/upload, deterministic verdict display, Hindi/English Gemini Live
 *   voice Q&A, explicit owner Approve/Reject gate, and demo baseline resets.
 */
import { useCallback, useEffect, useState } from 'react';
import { ApprovalBar } from './components/ApprovalBar';
import { BillCapture } from './components/BillCapture';
import { HeaderBar } from './components/HeaderBar';
import { ReviewQueue } from './components/ReviewQueue';
import { VerdictSheet } from './components/VerdictSheet';
import { VoiceConsole } from './components/VoiceConsole';
import {
  analyzeBill,
  fetchHealth,
  fetchInvoices,
  fetchSamples,
  type HealthResponse,
  type InvoiceRecord,
  type SampleBill,
  seedDemoBaseline,
  submitDecision,
} from './lib/api';

/**
 * Root Munim web workspace component.
 */
export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [samples, setSamples] = useState<SampleBill[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const [h, s, invs] = await Promise.all([
        fetchHealth(),
        fetchSamples(),
        fetchInvoices(25),
      ]);
      setHealth(h);
      setSamples(s.samples);
      setInvoices(invs.items);
      setActiveInvoice((prev) => {
        if (prev) {
          const refreshed = invs.items.find((i) => i.id === prev.id);
          if (refreshed) return refreshed;
        }
        return invs.items[0] ?? null;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to connect to Munim API.');
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleAnalyzeFile = async (file: File) => {
    setErrorMsg(null);
    setActiveSampleId(null);
    setAnalyzing(true);
    try {
      const res = await analyzeBill({ file });
      setActiveInvoice(res.invoice);
      const list = await fetchInvoices(25);
      setInvoices(list.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bill analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeSample = async (sampleId: string) => {
    setErrorMsg(null);
    setActiveSampleId(sampleId);
    setAnalyzing(true);
    try {
      const res = await analyzeBill({ sampleId, forceReanalyze: true });
      setActiveInvoice(res.invoice);
      const list = await fetchInvoices(25);
      setInvoices(list.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sample bill analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDecision = async (decision: 'APPROVED' | 'REJECTED', note?: string) => {
    if (!activeInvoice) return;
    setErrorMsg(null);
    setSubmittingDecision(true);
    try {
      const res = await submitDecision(activeInvoice.id, decision, note);
      setActiveInvoice(res.invoice);
      const list = await fetchInvoices(25);
      setInvoices(list.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save decision.');
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleResetDemo = async () => {
    setErrorMsg(null);
    setResetting(true);
    setActiveSampleId(null);
    try {
      await seedDemoBaseline(true);
      const list = await fetchInvoices(25);
      setInvoices(list.items);
      setActiveInvoice(list.items[0] ?? null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reset demo data.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#141413]">
      <HeaderBar health={health} resetting={resetting} onResetDemo={handleResetDemo} />

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-md border border-[#F1C4C0] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#991B1B]"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-5">
            <BillCapture
              samples={samples}
              analyzing={analyzing}
              activeSampleId={activeSampleId}
              onAnalyzeFile={handleAnalyzeFile}
              onAnalyzeSample={handleAnalyzeSample}
            />
            <VoiceConsole
              activeInvoiceId={activeInvoice?.id}
              activeInvoiceLabel={
                activeInvoice
                  ? `${activeInvoice.supplierName} (${activeInvoice.invoiceNumberRaw})`
                  : undefined
              }
            />
            <div className="hidden lg:block">
              <ReviewQueue
                invoices={invoices}
                activeId={activeInvoice?.id ?? null}
                onSelect={(inv) => setActiveInvoice(inv)}
              />
            </div>
          </div>

          <div className="space-y-5 lg:col-span-7">
            <VerdictSheet invoice={activeInvoice} />
            <ApprovalBar
              invoice={activeInvoice}
              submitting={submittingDecision}
              onDecide={handleDecision}
            />
            <div className="lg:hidden">
              <ReviewQueue
                invoices={invoices}
                activeId={activeInvoice?.id ?? null}
                onSelect={(inv) => setActiveInvoice(inv)}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
