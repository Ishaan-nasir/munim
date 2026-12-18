/**
 * Feature: Claude-Inspired Push-Over Sidebar & Persistent Chat History (`components/AppSidebar.tsx`)
 * Use Cases:
 * - Warm beige drawer matching Claude mobile sidebar ergonomics: navigation across all 6 Munim
 *   pages (`agent`, `dashboard`, `documents`, `receivables`, `gst`, `brain`), persistent Firestore
 *   Starred & Recent chats, bottom workspace pill, New Chat green FAB, Reset Demo, and Android APK link.
 */
import {
  Brain,
  Building2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  LayoutDashboard,
  MessageSquareText,
  Plus,
  ReceiptIndianRupee,
  RotateCcw,
  Star,
  X,
} from 'lucide-react';
import type { ChatSummaryItem, HealthResponse } from '../lib/api';

export type NavSection =
  | 'agent'
  | 'dashboard'
  | 'documents'
  | 'receivables'
  | 'gst'
  | 'brain';

interface AppSidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  chats: ChatSummaryItem[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onToggleStar: (chatId: string) => void;
  onResetDemo: () => void;
  resetting: boolean;
  health: HealthResponse | null;
  pendingCount: number;
  overdueCount: number;
  onCloseMobile?: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof MessageSquareText;
}> = [
  { id: 'agent', label: 'Chats', icon: MessageSquareText },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'documents', label: 'Documents', icon: FileCheck2 },
  { id: 'receivables', label: 'Receivables', icon: ReceiptIndianRupee },
  { id: 'gst', label: 'GST & Reports', icon: FileSpreadsheet },
  { id: 'brain', label: 'Company Brain', icon: Brain },
];

export function AppSidebar({
  activeSection,
  onSelectSection,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onToggleStar,
  onResetDemo,
  resetting,
  health,
  pendingCount,
  overdueCount,
  onCloseMobile,
}: AppSidebarProps) {
  const starred = chats.filter((c) => c.starred);
  const recents = chats.filter((c) => !c.starred);

  return (
    <aside className="flex h-full w-full flex-col bg-[#F1ECE2] text-[#161B17]">
      {/* Editorial Brand Header */}
      <div className="flex items-center justify-between px-5 pt-5 pb-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#14532D] text-sm font-bold text-[#F5EFE6]">
            ₹
          </span>
          <span className="text-xl font-bold tracking-tight text-[#14532D]">Munim</span>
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
            item.id === 'documents' && pendingCount > 0
              ? pendingCount
              : item.id === 'receivables' && overdueCount > 0
                ? overdueCount
                : null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[14px] font-medium transition-colors ${
                active
                  ? 'bg-[#E3DAC6] text-[#14532D] font-semibold'
                  : 'text-[#313832] hover:bg-[#E8E1D1]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`h-[17px] w-[17px] ${active ? 'text-[#14532D]' : 'text-[#5C584E]'}`} />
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

      {/* Scrollable Persistent Chats (Starred & Recents) */}
      <div className="munim-scroll mt-3 flex-1 overflow-y-auto px-3 pb-4">
        {starred.length > 0 && (
          <div className="mb-3">
            <div className="px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[#756F63]">
              Starred
            </div>
            <div className="space-y-0.5">
              {starred.map((chat) => (
                <ChatRow
                  key={chat.id}
                  chat={chat}
                  active={activeSection === 'agent' && activeChatId === chat.id}
                  onSelect={() => onSelectChat(chat.id)}
                  onToggleStar={() => onToggleStar(chat.id)}
                />
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[#756F63]">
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

      {/* Bottom Utility Links + Claude-Style User Pill & Green New Chat FAB */}
      <div className="border-t border-[#E4DBCA] px-3 pt-2.5 pb-4">
        <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
          <a
            href="/munim-app.apk"
            download="munim-app.apk"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[#14532D] hover:bg-[#E3DAC6]"
          >
            <Download className="h-3.5 w-3.5" />
            Android APK
          </a>
          <button
            type="button"
            disabled={resetting}
            onClick={onResetDemo}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#5C584E] hover:bg-[#E3DAC6] disabled:opacity-50"
          >
            <RotateCcw className={`h-3 w-3 ${resetting ? 'animate-spin' : ''}`} />
            Reset demo
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2 rounded-full border border-[#DFD5C2] bg-[#FAF6EE] px-2.5 py-1.5 shadow-xs">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#14532D] text-[11px] font-bold text-[#F5EFE6]">
              M
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 truncate text-xs font-semibold text-[#161B17]">
                Demo SMB
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health?.storeMode === 'firestore' ? 'bg-[#15803D]' : 'bg-[#B45309]'
                  }`}
                />
              </div>
            </div>
            <Building2 className="h-3.5 w-3.5 shrink-0 text-[#756F63]" />
          </div>

          <button
            type="button"
            onClick={onNewChat}
            title="Start new Munim chat"
            aria-label="New chat"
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
      className={`group flex items-center justify-between gap-1 rounded-xl px-3 py-2 text-[13px] transition-colors ${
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
