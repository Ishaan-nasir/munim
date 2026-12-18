/**
 * Feature: Company Brain, 5-Branch Vectorless Tree Inspector & Supplier Watchlist (`components/CompanyBrainVendorsView.tsx`)
 * Use Cases:
 * - Shows the Vectorless Hierarchical Tree Index (`Payables`, `Receivables`, `GST Filings`,
 *   `Company Brain`, `Past Chats`) stored persistently in Cloud Firestore.
 * - Lets owner save rules into Company Brain via UI or voice, and inspect vendor averages/flags.
 */
import { AlertTriangle, Brain, GitFork, Menu, Plus, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { addBrainFact, type WorkspaceSummary } from '../lib/api';

interface CompanyBrainVendorsViewProps {
  summary: WorkspaceSummary | null;
  onOpenSidebarMobile: () => void;
  onSummaryUpdated: (summary: WorkspaceSummary) => void;
  onAskMunim: (question: string) => void;
}

export function CompanyBrainVendorsView({
  summary,
  onOpenSidebarMobile,
  onSummaryUpdated,
  onAskMunim,
}: CompanyBrainVendorsViewProps) {
  const [newRule, setNewRule] = useState('');
  const [saving, setSaving] = useState(false);

  const tree = summary?.treeStats;
  const facts = summary?.brainFacts ?? [];
  const suppliers = summary?.suppliers ?? [];

  const handleAddRule = async () => {
    const txt = newRule.trim();
    if (txt.length < 3 || saving) return;
    setSaving(true);
    try {
      const res = await addBrainFact(txt, 'rule');
      setNewRule('');
      onSummaryUpdated(res.summary);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F5EFE6]">
      <header className="flex items-center justify-between border-b border-[#E4DBCA] bg-[#FBF8F3] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            aria-label="Open menu"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DFD5C2] bg-[#F5EFE6] text-[#161B17] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#14532D]">
              Vectorless Tree &amp; Watchlist
            </div>
            <h1 className="text-base font-bold text-[#161B17]">Company Brain &amp; Supplier Memory</h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onAskMunim('What rules are in my Company Brain and which suppliers are on the watchlist?')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Recall by Voice
        </button>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-5xl space-y-5">
          {/* 5-Branch Vectorless Tree Architecture Inspector */}
          <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitFork className="h-4 w-4 text-[#14532D]" />
                <h2 className="text-sm font-bold text-[#161B17]">
                  Persistent Vectorless Hierarchical Tree Index
                </h2>
              </div>
              <span className="font-mono-tabular rounded-full bg-[#E6F2EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#14532D]">
                {tree?.totalNodes ?? 0} nodes · zero embedding chunk drift
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                { label: 'Payables', count: tree?.payablesNodes ?? 0 },
                { label: 'Receivables', count: tree?.receivablesNodes ?? 0 },
                { label: 'GST Filings', count: tree?.gstFilingNodes ?? 0 },
                { label: 'Company Brain', count: tree?.companyBrainNodes ?? 0 },
                { label: 'Past Chats', count: tree?.pastChatNodes ?? 0 },
              ].map((b) => (
                <div
                  key={b.label}
                  className="rounded-xl border border-[#EAE1D0] bg-[#FAF6EE] px-3 py-2"
                >
                  <div className="text-[11px] font-medium text-[#6B6559]">{b.label}</div>
                  <div className="font-mono-tabular text-lg font-bold text-[#14532D]">{b.count}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Company Brain Persistent Rules */}
          <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
              <Brain className="h-4 w-4 text-[#14532D]" />
              Remember Something About the Business
            </h2>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={newRule}
                onChange={(e) => setNewRule(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddRule();
                }}
                placeholder="e.g. Hold transport bills above ₹15,000 without signed LR copy"
                className="min-w-0 flex-1 rounded-xl border border-[#DFD5C2] bg-[#FFFFFF] px-3 py-2 text-xs text-[#161B17] focus:border-[#14532D] focus:outline-none"
              />
              <button
                type="button"
                disabled={saving || newRule.trim().length < 3}
                onClick={() => void handleAddRule()}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-[#F5EFE6] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                Save
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {facts.map((fact) => (
                <div
                  key={fact.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#EAE1D0] bg-[#FFFFFF] px-3.5 py-2.5 text-xs"
                >
                  <span className="text-[#161B17]">{fact.text}</span>
                  <span className="shrink-0 rounded-full bg-[#EFE9DC] px-2 py-0.5 text-[10px] font-bold uppercase text-[#14532D]">
                    {fact.category}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Supplier Memory & Watchlist */}
          <div className="rounded-2xl border border-[#DFD5C2] bg-[#FBF8F3] p-4">
            <h2 className="text-sm font-bold text-[#161B17]">Supplier Compliance Directory</h2>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {suppliers.map((sup) => (
                <div
                  key={sup.name}
                  className="rounded-xl border border-[#EAE1D0] bg-[#FFFFFF] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#161B17]">{sup.name}</span>
                    {sup.watchlist && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-[#C2352B]">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        WATCHLIST
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tabular mt-1 text-[11px] text-[#5D574C]">
                    GSTIN: {sup.gstins.join(', ') || 'None'}
                  </div>
                  <div className="font-mono-tabular mt-1 text-[#6B6559]">
                    Approved: {sup.totalApprovedFormatted} · Avg: {sup.averageApprovedFormatted} ·
                    Flags: {sup.flaggedCount}/{sup.billCount}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
