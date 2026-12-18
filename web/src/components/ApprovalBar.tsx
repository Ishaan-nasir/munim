/**
 * Feature: Explicit Human Approval Gate (`web/src/components/ApprovalBar.tsx`)
 * Use Cases:
 * - Enforces Munim's hard invariant: nothing is paid or approved automatically.
 * - Requires explicit owner tap on `Reject bill` or `Approve payout` (persisting timestamped
 *   decision + audit event to Cloud Firestore).
 */
import { Check, Lock, X } from 'lucide-react';
import { useState } from 'react';
import type { InvoiceRecord } from '../lib/api';

interface ApprovalBarProps {
  invoice: InvoiceRecord | null;
  submitting: boolean;
  onDecide: (decision: 'APPROVED' | 'REJECTED', note?: string) => void;
}

/**
 * Renders owner decision buttons when pending, or immutable decision audit stamp once decided.
 */
export function ApprovalBar({ invoice, submitting, onDecide }: ApprovalBarProps) {
  const [note, setNote] = useState('');

  if (!invoice) return null;

  if (invoice.status !== 'PENDING_APPROVAL') {
    const isApproved = invoice.status === 'APPROVED';
    return (
      <section className="rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-[#5C5A54]" />
            <div>
              <div className="text-sm font-semibold text-[#141413]">
                Owner decision recorded:{' '}
                <span className={isApproved ? 'text-[#15803D]' : 'text-[#C2352B]'}>
                  {invoice.status}
                </span>
              </div>
              <div className="text-xs text-[#5C5A54]">
                {invoice.decidedAt
                  ? `Saved at ${new Date(invoice.decidedAt).toLocaleString()}`
                  : 'Saved in ledger'}
                {invoice.decisionNote ? ` · Note: "${invoice.decisionNote}"` : ''}
              </div>
            </div>
          </div>
          <span className="font-mono-tabular text-xs text-[#5C5A54]">{invoice.id}</span>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-[#E5E2DA] bg-[#FFFFFF] px-5 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[#141413]">Owner decision required</h3>
          <p className="text-xs text-[#5C5A54]">
            Nothing is paid or posted without your tap. Decision is logged in Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              onDecide('REJECTED', note.trim() || undefined);
              setNote('');
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#C2352B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#A62B22] disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
            Reject bill
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              onDecide('APPROVED', note.trim() || undefined);
              setNote('');
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#15803D] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#F0FDF4] disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            Approve payout
          </button>
        </div>
      </div>

      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional note for ledger audit (e.g. Verified GSTIN over phone)"
        className="mt-3 w-full rounded-md border border-[#E5E2DA] bg-[#FAFAF7] px-3 py-1.5 text-xs text-[#141413] placeholder:text-[#8A877E] focus:border-[#1D4ED8] focus:outline-none"
      />
    </section>
  );
}
