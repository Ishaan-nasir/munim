/**
 * Feature: Recent Supplier Bills Review Ledger (`web/src/components/ReviewQueue.tsx`)
 * Use Cases:
 * - Lists analyzed and baseline seeded bills so owners can inspect history and switch context.
 */
import type { InvoiceRecord } from '../lib/api';

interface ReviewQueueProps {
  invoices: InvoiceRecord[];
  activeId: string | null;
  onSelect: (invoice: InvoiceRecord) => void;
}

/**
 * Renders compact ledger rows for recent supplier bills.
 */
export function ReviewQueue({ invoices, activeId, onSelect }: ReviewQueueProps) {
  return (
    <section className="rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-[#141413]">Bill ledger</h2>
        <span className="font-mono-tabular text-xs text-[#5C5A54]">{invoices.length} bills</span>
      </div>

      {invoices.length === 0 ? (
        <p className="mt-2 text-xs text-[#5C5A54]">No bills recorded yet.</p>
      ) : (
        <div className="mt-3 divide-y divide-[#EEECE6] rounded-md border border-[#E5E2DA]">
          {invoices.slice(0, 8).map((inv) => {
            const isSelected = inv.id === activeId;
            return (
              <button
                key={inv.id}
                type="button"
                onClick={() => onSelect(inv)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-xs transition-colors ${
                  isSelected ? 'bg-[#EFF6FF]/60' : 'bg-[#FFFFFF] hover:bg-[#FAFAF7]'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[#141413]">{inv.supplierName}</div>
                  <div className="font-mono-tabular mt-0.5 text-[11px] text-[#5C5A54]">
                    {inv.invoiceNumberRaw} · {inv.status.replace('_', ' ')}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono-tabular font-semibold text-[#141413]">
                    {inv.grandTotalFormatted}
                  </div>
                  <div
                    className={`font-mono-tabular text-[11px] font-semibold ${
                      inv.verdict.tier === 'HIGH'
                        ? 'text-[#C2352B]'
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
      )}
    </section>
  );
}
