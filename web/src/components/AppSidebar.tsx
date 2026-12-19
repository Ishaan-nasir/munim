/**
 * Feature: Claude-Inspired Sidebar, Persistent History & Profile Trigger (`components/AppSidebar.tsx`)
 * Use Cases:
 * - Warm beige drawer & desktop rail housing Advisor, Review Queue (w/ badge), Dashboard,
 *   Documents, Receivables, GST & Reports, Company Brain, and Audit History.
 * - Bottom-left Business Profile Pill opens Settings & Profile (`onOpenSettings`), keeping demo
 *   reset safely tucked inside Settings.
 */
import {
  Bookmark,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  MessageSquareText,
  Moon,
  Plus,
  ReceiptIndianRupee,
  Search,
  Settings,
  Star,
  Sun,
  X,
} from 'lucide-react';
import type { BusinessProfile, ChatSummaryItem, HealthResponse } from '../lib/api';
import type { MunimTheme } from '../lib/theme';
import { MunimMark } from './MunimMark';

export type NavSection =
  | 'agent'
  | 'queue'
  | 'dashboard'
  | 'documents'
  | 'receivables'
  | 'gst'
  | 'brain'
  | 'history'
  | 'settings';

interface AppSidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  chats: ChatSummaryItem[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onToggleStar: (chatId: string) => void;
  onOpenSearch: () => void;
  profile: BusinessProfile | null;
  userName?: string;
  health: HealthResponse | null;
  reviewQueueCount: number;
  pendingCount: number;
  overdueCount: number;
  theme?: MunimTheme;
  onToggleTheme?: () => void;
  onCloseMobile?: () => void;
}

const NAV_ITEMS: Array<{
  id: Exclude<NavSection, 'settings'>;
  label: string;
  icon: typeof MessageSquareText;
}> = [
  { id: 'agent', label: 'Advisor', icon: MessageSquareText },
  { id: 'queue', label: 'Review Queue', icon: ClipboardCheck },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'documents', label: 'Bills', icon: FileCheck2 },
  { id: 'receivables', label: 'Receivables', icon: ReceiptIndianRupee },
  { id: 'gst', label: 'GST & Reports', icon: FileSpreadsheet },
  { id: 'brain', label: 'Business Memory', icon: Bookmark },
  { id: 'history', label: 'History', icon: History },
];

export function AppSidebar({
  activeSection,
  onSelectSection,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onToggleStar,
  onOpenSearch,
  profile,
  userName,
  health,
  reviewQueueCount,
  pendingCount,
  overdueCount,
  theme = 'light',
  onToggleTheme,
  onCloseMobile,
}: AppSidebarProps) {
  const starred = chats.filter((c) => c.starred);
  const recents = chats.filter((c) => !c.starred);

  return (
    <aside className="flex h-full w-full flex-col bg-[#F1F0EB] text-[#111714]">
      {/* Brand Header with Mobile Close */}
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <div className="flex items-center gap-2.5">
          <MunimMark size={28} />
          <span className="font-display text-[19px] font-extrabold tracking-tight text-[#0F3321]">Munim</span>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-[#5D574C] hover:bg-[#E5DEC9]/60 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Primary Platform Sections */}
      <nav className="space-y-0.5 px-3 py-1" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          const badge =
            item.id === 'queue' && reviewQueueCount > 0
              ? reviewQueueCount
              : item.id === 'documents' && pendingCount > 0
                ? pendingCount
                : item.id === 'receivables' && overdueCount > 0
                  ? overdueCount
                  : null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13.5px] font-medium transition-colors ${
                active
                  ? 'bg-[#E3DAC6] font-semibold text-[#14532D]'
                  : 'text-[#313832] hover:bg-[#E8E1D1]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-[17px] w-[17px] ${active ? 'text-[#14532D]' : 'text-[#5C584E]'}`}
                />
                {item.label}
              </span>
              {badge !== null && (
                <span className="rounded-full bg-[#14532D]/12 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#14532D]">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sleek Frosted Universal Search Trigger (Single Entry Point) */}
      <div className="px-3 pt-2.5 pb-1">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Universal Search"
          className="munim-press flex w-full items-center justify-between gap-2 rounded-2xl border border-[#111714]/10 bg-white/75 px-3 py-2 text-left text-[12.5px] text-[#6B6559] shadow-[0_2px_10px_rgba(15,51,33,0.03)] transition-colors hover:bg-white"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
            <span className="truncate font-medium">Search bills, alerts, dues…</span>
          </span>
          <kbd className="hidden shrink-0 rounded-md border border-[#111714]/10 bg-[#F2F1EC] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B6559] sm:inline-block">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Scrollable Persistent Advisor Conversations */}
      <div className="munim-scroll mt-1.5 flex-1 overflow-y-auto px-3 pb-3">
        {starred.length > 0 && (
          <div className="mb-3">
            <div className="px-3 py-1 text-[11px] font-semibold tracking-wide text-[#756F63]">
              Starred
            </div>
            <div className="space-y-0.5">
              {starred.map((chat) => (
                <div key={chat.id} className="munim-star-slide">
                  <ChatRow
                    chat={chat}
                    active={activeSection === 'agent' && activeChatId === chat.id}
                    onSelect={() => onSelectChat(chat.id)}
                    onToggleStar={() => onToggleStar(chat.id)}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="px-3 py-1 text-[11px] font-semibold tracking-wide text-[#756F63]">
            Recents
          </div>
          {recents.length === 0 && starred.length === 0 ? (
            <div className="px-3 py-2 text-xs text-[#756F63]">No saved chats yet.</div>
          ) : (
            <div className="space-y-0.5">
              {recents.map((chat) => (
                <ChatRow
                  key={chat.id}
                  chat={chat}
                  active={activeSection === 'agent' && activeChatId === chat.id}
                  onSelect={() => onSelectChat(chat.id)}
                  onToggleStar={() => onToggleStar(chat.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Theme Toggle + Profile & Settings Pill + New Conversation FAB */}
      <div className="border-t border-[#E4DBCA] px-3 pt-2.5 pb-4">
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="munim-press mb-2.5 flex w-full items-center justify-between rounded-2xl border border-[#DFD5C2] bg-[#FAF6EE] px-3 py-2 text-xs font-semibold text-[#161B17] hover:bg-[#EAE1D0]"
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Moon className="h-3.5 w-3.5 text-[#C8F05E]" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-[#14532D]" />
              )}
              <span>{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            </span>
            <span
              className={`relative flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                theme === 'dark' ? 'bg-[#16A34A]' : 'bg-[#D5D1C7]'
              }`}
            >
              <span
                className={`h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  theme === 'dark' ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        )}
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => onSelectSection('settings')}
            aria-label="Open Business Profile and Settings"
            className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-2xl border px-2.5 py-2 text-left transition-colors ${
              activeSection === 'settings'
                ? 'border-[#14532D] bg-[#E3DAC6]'
                : 'border-[#DFD5C2] bg-[#FAF6EE] hover:bg-[#EAE1D0]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#14532D] text-xs font-bold text-[#F5EFE6]">
                {(profile?.businessName || userName || 'M').slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 truncate text-xs font-semibold text-[#161B17]">
                  <span className="truncate">{profile?.businessName || 'Kamal Hardware'}</span>
                  <span
                    title={health?.storeMode === 'firestore' ? 'Cloud synced' : 'Local store'}
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      health?.storeMode === 'firestore' ? 'bg-[#15803D]' : 'bg-[#B45309]'
                    }`}
                  />
                </div>
                <div className="truncate text-[10px] text-[#6B6559]">
                  Settings · {userName || 'Owner'}
                </div>
              </div>
            </div>
            <span className="flex shrink-0 items-center text-[#5D574C]">
              <Settings className="h-3.5 w-3.5" />
              <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={onNewChat}
            title="New Advisor conversation"
            aria-label="New conversation"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#14532D] text-[#F5EFE6] shadow-sm transition-transform hover:scale-105 hover:bg-[#1B5E3A]"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
      </div>
    </aside>
  );
}

function ChatRow({
  chat,
  active,
  onSelect,
  onToggleStar,
}: {
  chat: ChatSummaryItem;
  active: boolean;
  onSelect: () => void;
  onToggleStar: () => void;
}) {
  return (
    <div
      className={`group flex items-center justify-between gap-1 rounded-xl px-3 py-1.5 text-[13px] transition-colors ${
        active
          ? 'bg-[#E3DAC6] font-semibold text-[#14532D]'
          : 'text-[#2D342E] hover:bg-[#E8E1D1]'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="min-w-0 flex-1 truncate text-left"
        title={chat.title}
      >
        {chat.title}
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleStar();
        }}
        aria-label={chat.starred ? 'Unstar chat' : 'Star chat'}
        className={`shrink-0 rounded p-1 transition-opacity ${
          chat.starred
            ? 'text-[#14532D] opacity-100'
            : 'text-[#8C8474] opacity-0 group-hover:opacity-100'
        }`}
      >
        <Star className={`h-3.5 w-3.5 ${chat.starred ? 'fill-[#14532D]' : ''}`} />
      </button>
    </div>
  );
}
