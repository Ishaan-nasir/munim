/**
 * Feature: Munim Workspace Header Bar (`web/src/components/HeaderBar.tsx`)
 * Use Cases:
 * - Displays brand mark, active database status (`Cloud Firestore` vs `Local`), and a 1-click
 *   `Reset demo` button so judges can cleanly reset the seeded duplicate trap anytime.
 */
import { RotateCcw } from 'lucide-react';
import type { HealthResponse } from '../lib/api';

interface HeaderBarProps {
  health: HealthResponse | null;
  resetting: boolean;
  onResetDemo: () => void;
}

/**
 * Renders top navigation bar with store status and demo reset control.
 */
export function HeaderBar({ health, resetting, onResetDemo }: HeaderBarProps) {
  const isFirestore = health?.storeMode === 'firestore';

  return (
    <header className="border-b border-[#E5E2DA] bg-[#FFFFFF]">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-baseline gap-3">
          <span className="text-xl font-bold tracking-tight text-[#141413]">₹ Munim</span>
          <span className="hidden text-sm text-[#5C5A54] sm:inline">
            Supplier bill risk check
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-xs font-medium text-[#5C5A54]">
            <span
              className={`h-2 w-2 rounded-full ${
                health?.ok ? (isFirestore ? 'bg-[#15803D]' : 'bg-[#B45309]') : 'bg-[#C2352B]'
              }`}
            />
            {isFirestore ? 'Cloud Firestore' : 'Local store'}
          </span>

          <button
            type="button"
            onClick={onResetDemo}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FAFAF7] px-3 py-1.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F0EFE9] disabled:opacity-50"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} />
            {resetting ? 'Resetting...' : 'Reset demo'}
          </button>
        </div>
      </div>
    </header>
  );
}
