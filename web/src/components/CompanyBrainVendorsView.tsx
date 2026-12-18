/**
 * Feature: Business Memory Rules & Supplier Watchlist Directory (`components/CompanyBrainVendorsView.tsx`)
 */
import { AlertTriangle, Brain, Menu, MessageSquareText, Plus } from 'lucide-react';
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
    <div className="flex h-full flex-col overflow-hidden bg-[#F4EFE6]">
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
          <h1 className="font-display truncate text-xl font-semibold text-[#0F3321]">
            Business Memory
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onAskMunim('What rules are in my Business Memory and which suppliers are flagged?')}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0F3321] px-3.5 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#14532D]"
        >
          <MessageSquareText className="h-3.5 w-3.5" />
          <span>Recall</span>
        </button>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Persistent Business Rules */}
          <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5 lg:col-span-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
              <Brain className="h-4 w-4 text-[#14532D]" />
              <span>Saved Business Rules</span>
            </h2>
            <p className="mt-0.5 text-xs text-[#6B6559]">
              Munim applies these rules automatically when checking bills or answering voice queries.
            </p>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={newRule}
                onChange={(e) => setNewRule(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddRule();
                }}
                placeholder="e.g. Hold transport bills above ₹15,000 without LR"
                className="min-w-0 flex-1 rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-xs text-[#161B17] focus:border-[#14532D] focus:outline-none"
              />
              <button
                type="button"
                disabled={saving || newRule.trim().length < 3}
                onClick={() => void handleAddRule()}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#0F3321] px-3.5 py-2 text-xs font-semibold text-[#F5EFE6] hover:bg-[#14532D] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                Save
              </button>
            </div>

            <div className="mt-3.5 space-y-2">
              {facts.map((fact) => (
                <div
                  key={fact.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-[#EAE1D0] bg-white px-3.5 py-3 text-xs"
                >
                  <span className="leading-relaxed text-[#161B17]">{fact.text}</span>
                  <span className="shrink-0 rounded-full bg-[#EFE9DC] px-2 py-0.5 text-[10px] font-bold uppercase text-[#14532D]">
                    {fact.category}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Supplier Directory */}
          <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5 lg:col-span-7">
            <h2 className="text-sm font-bold text-[#161B17]">Supplier Compliance Directory</h2>
            <p className="mt-0.5 text-xs text-[#6B6559]">
              Historical approved spend, GSTIN consistency, and flagged risk counts per vendor.
            </p>
            <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {suppliers.map((sup) => {
                const isFlagged = sup.flaggedCount > 0 || sup.hasGstinConflict;
                const watchReason = sup.hasGstinConflict
                  ? 'GSTIN conflict'
                  : `${sup.flaggedCount} flagged`;
                return (
                  <div
                    key={sup.name}
                    className="rounded-2xl border border-[#EAE1D0] bg-white p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#161B17]">{sup.name}</span>
                      {isFlagged && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-[#B3261E]">
                          <AlertTriangle className="h-2.5 w-2.5" />
                          {watchReason}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tabular mt-1.5 text-[11px] text-[#5D574C]">
                      GSTIN: {sup.gstins.join(', ') || 'None'}
                    </div>
                    <div className="tabular-nums mt-1.5 text-[#6B6559]">
                      Approved: {sup.totalApprovedFormatted} · Avg: {sup.averageApprovedFormatted} ·
                      Flags: {sup.flaggedCount}/{sup.billCount}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
