/**
 * Feature: Shared Editorial Top Header (`components/PageTopBar.tsx`)
 * Use Cases:
 * - Clean minimal header keeping ONLY Alerts (with live badge) and optional view actions.
 * - Search and Settings live exclusively in the Sidebar (`AppSidebar`).
 */
import { Bell, Menu } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkspaceAlertItem } from '../lib/api';
import { NotificationsBellPopover } from './SearchNotificationsBar';

interface PageTopBarProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  onOpenSidebarMobile: () => void;
  onOpenQueue?: () => void;
  reviewQueueCount?: number;
  alerts?: WorkspaceAlertItem[];
  onSelectAlert?: (alert: WorkspaceAlertItem) => void;
  actions?: ReactNode;
}

export function PageTopBar({
  title,
  subtitle,
  eyebrow,
  onOpenSidebarMobile,
  onOpenQueue,
  reviewQueueCount = 0,
  alerts,
  onSelectAlert,
  actions,
}: PageTopBarProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#0F3321]/[0.07] bg-[#FBF9F5]/95 px-4 py-3 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenSidebarMobile}
          aria-label="Open menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#0F3321]/10 bg-white text-[#141A16] shadow-[0_2px_8px_rgba(15,51,33,0.04)] hover:bg-[#F3EEE4] lg:hidden"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>
        <div className="min-w-0">
          {eyebrow && (
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-[#15803D]">
              {eyebrow}
            </p>
          )}
          <h1 className="font-display truncate text-xl font-bold tracking-tight text-[#111714] sm:text-2xl">
            {title}
          </h1>
          {subtitle && (
            <p className="hidden truncate text-[11px] text-[#666055] sm:block">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {actions}
        {alerts && onSelectAlert ? (
          <NotificationsBellPopover alerts={alerts} onSelectAlert={onSelectAlert} />
        ) : onOpenQueue ? (
          <button
            type="button"
            onClick={onOpenQueue}
            aria-label={`Review queue (${reviewQueueCount})`}
            title="Review Queue & Bank Alerts"
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#0F3321]/10 bg-white text-[#232B25] shadow-[0_2px_8px_rgba(15,51,33,0.04)] transition-colors hover:bg-[#F3EEE4]"
          >
            <Bell className="h-4 w-4" />
            {reviewQueueCount > 0 && (
              <span className="font-mono-tabular absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C2352B] px-1 text-[9px] font-bold text-white ring-2 ring-[#FBF9F5]">
                {reviewQueueCount > 99 ? '99+' : reviewQueueCount}
              </span>
            )}
          </button>
        ) : null}
      </div>
    </header>
  );
}
