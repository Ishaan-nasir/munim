/**
 * Feature: Native Account Header & Grouped Drill-Down Settings (`components/SettingsView.tsx`)
 * Use Cases:
 * - Clean dark curved Account Header (`avatar`, name, email, role) flowing into a frosted
 *   rounded sheet with iOS-style grouped list sections & inline toggles (`Dark Mode`, `Alerts`).
 * - Tapping any row slides cleanly (`munim-slide-right`) into its focused sub-view:
 *   `profile`, `gmail`, `voice`, `team`, or `rules` — zero cluttered wall of forms!
 */
import {
  Bell,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Landmark,
  LogOut,
  MailCheck,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  UserPlus,
  Users,
  Volume2,
} from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import {
  addBankAccountDigits,
  authorizeGmailOAuth,
  type BusinessProfile,
  type ComplianceRulePack,
  confirmBankAlert,
  deleteBankAccountDigits,
  disconnectGmail,
  type GmailStatusResponse,
  inviteTeamMember,
  type PublicUser,
  removeTeamMember,
  syncGmailInbox,
  updateSettingsProfile,
  type WorkspaceMember,
  type WorkspaceSummary,
} from '../lib/api';
import type { MunimTheme } from '../lib/theme';
import { HoldConfirmModal } from './micro/HoldConfirmModal';

export const VOICE_PRESETS = [
  { id: 'en-in-advisor-3', label: 'Kabir · Everyday CFO (Hinglish)' },
  { id: 'en-in-advisor-12', label: 'Raghu · Senior Munim-ji (Hinglish)' },
  { id: 'hi-in-advisor-12', label: 'Meera · Delhi Hindi (Warm)' },
  { id: 'en-in-advisor-5', label: 'Dev · Calm Counsel (Hinglish)' },
] as const;

type SettingsSubPage = 'root' | 'profile' | 'gmail' | 'voice' | 'team' | 'rules';

interface SettingsViewProps {
  user: PublicUser | null;
  profile: BusinessProfile | null;
  members: WorkspaceMember[];
  rules: ComplianceRulePack[];
  gmailStatus: GmailStatusResponse | null;
  onGmailStatusChanged: (next: GmailStatusResponse) => void;
  onProfileSaved: (profile: BusinessProfile, summary: WorkspaceSummary) => void;
  onMembersChanged: (members: WorkspaceMember[]) => void;
  onWorkspaceRefresh: () => void;
  onResetDemo: () => Promise<void>;
  resetting: boolean;
  onLogout: () => Promise<void>;
  onOpenSidebarMobile: () => void;
  theme?: MunimTheme;
  onToggleTheme?: () => void;
}

export function SettingsView({
  user,
  profile,
  members,
  rules,
  gmailStatus,
  onGmailStatusChanged,
  onProfileSaved,
  onMembersChanged,
  onWorkspaceRefresh,
  onResetDemo,
  resetting,
  onLogout,
  onOpenSidebarMobile,
  theme = 'light',
  onToggleTheme,
}: SettingsViewProps) {
  const [subPage, setSubPage] = useState<SettingsSubPage>('root');

  const [businessName, setBusinessName] = useState(profile?.businessName ?? '');
  const [legalName, setLegalName] = useState(profile?.legalName ?? '');
  const [gstin, setGstin] = useState(profile?.gstin ?? '');
  const [financialYear, setFinancialYear] = useState(profile?.financialYear ?? 'FY 2026-27');
  const [filingFrequency, setFilingFrequency] = useState<'MONTHLY' | 'QRMP'>(
    profile?.filingFrequency ?? 'MONTHLY',
  );
  const [openingCashRupees, setOpeningCashRupees] = useState(
    profile ? String(Math.round(profile.openingCashPaise / 100)) : '485000',
  );
  const [msmeUdyamNumber, setMsmeUdyamNumber] = useState(profile?.msmeUdyamNumber ?? '');
  const [caEmail, setCaEmail] = useState(profile?.caEmail ?? '');
  const [defaultLanguage, setDefaultLanguage] = useState<'hinglish' | 'en' | 'hi'>(
    profile?.defaultLanguage ?? 'hinglish',
  );
  const [defaultVoiceId, setDefaultVoiceId] = useState(
    profile?.defaultVoiceId ?? 'en-in-advisor-3',
  );
  const [alertHighRisk, setAlertHighRisk] = useState(
    profile?.alertPreferences.highRiskBills ?? true,
  );
  const [alertGstDue, setAlertGstDue] = useState(
    profile?.alertPreferences.gstDueReminders ?? true,
  );
  const [alertOverdue, setAlertOverdue] = useState(
    profile?.alertPreferences.overdueReceivables ?? true,
  );

  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [bankNameInput, setBankNameInput] = useState('HDFC Bank');
  const [accountKindInput, setAccountKindInput] = useState<'bank' | 'card'>('bank');
  const [last4Input, setLast4Input] = useState('');
  const [addingDigits, setAddingDigits] = useState(false);
  const [syncingInbox, setSyncingInbox] = useState(false);

  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'accountant' | 'ca' | 'staff'>('ca');
  const [inviting, setInviting] = useState(false);

  const [confirmModal, setConfirmModal] = useState<{
    kind: 'reset_demo' | 'remove_member' | 'remove_bank';
    id?: string;
    title: string;
    description: string;
    holdLabel: string;
  } | null>(null);

  useEffect(() => {
    if (!profile) return;
    setBusinessName(profile.businessName);
    setLegalName(profile.legalName);
    setGstin(profile.gstin);
    setFinancialYear(profile.financialYear);
    setFilingFrequency(profile.filingFrequency);
    setOpeningCashRupees(String(Math.round(profile.openingCashPaise / 100)));
    setMsmeUdyamNumber(profile.msmeUdyamNumber);
    setCaEmail(profile.caEmail);
    setDefaultLanguage(profile.defaultLanguage);
    setDefaultVoiceId(profile.defaultVoiceId);
    setAlertHighRisk(profile.alertPreferences.highRiskBills);
    setAlertGstDue(profile.alertPreferences.gstDueReminders);
    setAlertOverdue(profile.alertPreferences.overdueReceivables);
  }, [profile]);

  const initials = (user?.name || profile?.businessName || 'MN')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();

  const bankAccounts = gmailStatus?.bankAccounts ?? [];
  const alerts = gmailStatus?.alerts ?? [];
  const currentVoiceLabel =
    VOICE_PRESETS.find((v) => v.id === defaultVoiceId)?.label.split(' (')[0] ?? 'Kabir';

  const handleSaveProfile = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    setSaveMsg(null);
    setSaving(true);
    try {
      const cashNum = Math.max(
        0,
        Number.parseInt(openingCashRupees.replace(/[^\d]/g, '') || '0', 10),
      );
      const res = await updateSettingsProfile({
        businessName,
        legalName,
        gstin,
        financialYear,
        filingFrequency,
        msmeUdyamNumber,
        openingCashPaise: cashNum * 100,
        defaultLanguage,
        defaultVoiceId,
        caEmail,
        alertPreferences: {
          highRiskBills: alertHighRisk,
          gstDueReminders: alertGstDue,
          overdueReceivables: alertOverdue,
        },
      });
      onProfileSaved(res.profile, res.summary);
      setSaveMsg('Settings saved cleanly.');
      window.setTimeout(() => setSaveMsg(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleHighRisk = async () => {
    const next = !alertHighRisk;
    setAlertHighRisk(next);
    try {
      const res = await updateSettingsProfile({
        alertPreferences: {
          highRiskBills: next,
          gstDueReminders: alertGstDue,
          overdueReceivables: alertOverdue,
        },
      });
      onProfileSaved(res.profile, res.summary);
    } catch {
      setAlertHighRisk(!next);
    }
  };

  const handleAddDigits = async (e: FormEvent) => {
    e.preventDefault();
    const digits = last4Input.replace(/[^\d]/g, '').slice(-4);
    if (digits.length !== 4 || addingDigits) return;
    setError(null);
    setAddingDigits(true);
    try {
      const res = await addBankAccountDigits({
        bankName: bankNameInput.trim() || 'Business Bank',
        accountKind: accountKindInput,
        last4: digits,
      });
      setLast4Input('');
      if (gmailStatus) {
        onGmailStatusChanged({ ...gmailStatus, bankAccounts: res.bankAccounts });
      }
      onWorkspaceRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add bank digits.');
    } finally {
      setAddingDigits(false);
    }
  };

  const handleRemoveDigits = async (id: string) => {
    try {
      const res = await deleteBankAccountDigits(id);
      if (gmailStatus) {
        onGmailStatusChanged({ ...gmailStatus, bankAccounts: res.bankAccounts });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove account digits.');
    }
  };

  const handleConnectGmail = async () => {
    setError(null);
    try {
      const res = await authorizeGmailOAuth();
      window.location.href = res.authorizeUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gmail OAuth unavailable right now.');
    }
  };

  const handleRunInboxSync = async () => {
    if (syncingInbox) return;
    setError(null);
    setSaveMsg(null);
    setSyncingInbox(true);
    try {
      const res = await syncGmailInbox('auto');
      setSaveMsg(
        `Synced: ${res.summary.bankAlertsParsed} bank alerts, ${res.summary.attachmentsImported} bills, ${res.summary.rejectedSecurityCount} blocked.`,
      );
      onWorkspaceRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inbox sync failed.');
    } finally {
      setSyncingInbox(false);
    }
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteName.trim() || !inviteEmail.trim() || inviting) return;
    setError(null);
    setInviting(true);
    try {
      const res = await inviteTeamMember({
        name: inviteName.trim(),
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      onMembersChanged(res.members);
      setInviteName('');
      setInviteEmail('');
      setSaveMsg('Team invitation sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not invite member.');
    } finally {
      setInviting(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      const res = await removeTeamMember(memberId);
      onMembersChanged(res.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    }
  };

  const subTitles: Record<SettingsSubPage, string> = {
    root: 'Account',
    profile: 'Business Profile',
    gmail: 'Gmail & Bank Digits',
    voice: 'Voice & Language',
    team: 'Team & CA Access',
    rules: 'Compliance Rules',
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F5F1]">
      <div className="munim-scroll flex-1 overflow-y-auto pb-24 lg:pb-10">
        {/* Top Curved Dark Account Header (modeled directly on Reference Image) */}
        <div className="bg-gradient-to-b from-[#0E1712] via-[#102018] to-[#0E291C] px-4 pt-4 pb-12 text-white sm:px-6">
          <div className="mx-auto max-w-2xl">
            <div className="flex items-center justify-between">
              {subPage === 'root' ? (
                <button
                  type="button"
                  onClick={onOpenSidebarMobile}
                  aria-label="Open menu"
                  className="munim-press flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white backdrop-blur-md lg:hidden"
                >
                  <Menu className="h-4.5 w-4.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSaveMsg(null);
                    setSubPage('root');
                  }}
                  className="munim-press inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/20"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Back
                </button>
              )}
              <span className="font-display text-sm font-semibold text-white/95">
                {subTitles[subPage]}
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/80">
                <Bell className="h-4 w-4" />
              </div>
            </div>

            {subPage === 'root' && (
              <div className="mt-6 flex flex-col items-center text-center">
                <div className="relative flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#C8F05E]/60 bg-gradient-to-br from-[#1C5E3B] to-[#0D2E1D] text-2xl font-bold text-[#F5EFE6] shadow-xl">
                  {initials}
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#C8F05E] text-[#0F3321] ring-2 ring-[#0E291C]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                  </span>
                </div>
                <h1 className="font-display mt-3.5 text-xl font-bold text-white">
                  {user?.name || 'Business Owner'}
                </h1>
                <p className="mt-0.5 text-xs text-white/65">
                  {user?.email || 'owner@business.in'}
                </p>
                <div className="mt-2.5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-[#E5F2E8]">
                  <span>{profile?.businessName || 'My Workspace'}</span>
                  <span className="h-1 w-1 rounded-full bg-[#C8F05E]" />
                  <span className="font-bold uppercase text-[#C8F05E]">
                    {user?.role || 'owner'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Rounded Sheet overlapping the curved dark header */}
        <div className="relative z-10 mx-auto -mt-7 max-w-2xl rounded-t-[32px] bg-[#F6F5F1] px-4 pt-5 pb-6 sm:px-6">
          {error && (
            <div className="mb-4 rounded-2xl border border-[#F5C6C3] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B3261E]">
              {error}
            </div>
          )}
          {saveMsg && (
            <div className="mb-4 flex items-center gap-2 rounded-2xl border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#15803D]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{saveMsg}</span>
            </div>
          )}

          {subPage === 'root' && (
            <div className="munim-rise space-y-4">
              {/* Group 1: Account & Workspace */}
              <div className="munim-card overflow-hidden p-1.5">
                <SettingsRow
                  icon={<Building2 className="h-4 w-4" />}
                  label="Business Profile & GSTIN"
                  meta={profile?.businessName || 'Set up'}
                  onClick={() => setSubPage('profile')}
                />
                <Divider />
                <SettingsRow
                  icon={<ShieldCheck className="h-4 w-4" />}
                  label="Cash & Compliance Rules"
                  meta={`${rules.length} active`}
                  onClick={() => setSubPage('rules')}
                />
                <Divider />
                <SettingsRow
                  icon={<Users className="h-4 w-4" />}
                  label="Team & CA Access"
                  meta={`${members.length} members`}
                  onClick={() => setSubPage('team')}
                />
              </div>

              {/* Group 2: Connections & Preferences */}
              <div className="munim-card overflow-hidden p-1.5">
                <SettingsRow
                  icon={<MailCheck className="h-4 w-4" />}
                  label="Gmail & Bank Last-4 Digits"
                  meta={bankAccounts.length > 0 ? `${bankAccounts.length} linked` : 'Link now'}
                  metaHighlight={bankAccounts.length === 0}
                  onClick={() => setSubPage('gmail')}
                />
                <Divider />
                <SettingsRow
                  icon={<Volume2 className="h-4 w-4" />}
                  label="Voice & Language"
                  meta={currentVoiceLabel.split(' · ')[0]}
                  onClick={() => setSubPage('voice')}
                />
                <Divider />
                <SettingsToggleRow
                  icon={<Bell className="h-4 w-4" />}
                  label="High-Risk Bill Alerts"
                  checked={alertHighRisk}
                  onToggle={() => void handleQuickToggleHighRisk()}
                />
                <Divider />
                {onToggleTheme && (
                  <>
                    <SettingsToggleRow
                      icon={
                        theme === 'dark' ? (
                          <Moon className="h-4 w-4 text-[#C8F05E]" />
                        ) : (
                          <Sun className="h-4 w-4" />
                        )
                      }
                      label="Dark Mode"
                      checked={theme === 'dark'}
                      onToggle={onToggleTheme}
                    />
                    <Divider />
                  </>
                )}
                <a
                  href="/munim-app.apk"
                  download="munim-app.apk"
                  className="munim-press flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left text-[13px] font-medium text-[#111714] hover:bg-[#F2F1EC]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F2F1EC] text-[#0F3321]">
                      <Download className="h-4 w-4" />
                    </span>
                    Download Android APK
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-[#6B6559]">
                    v2+v3
                    <ChevronRight className="h-4 w-4 opacity-50" />
                  </span>
                </a>
              </div>

              {/* Group 3: Session */}
              <div className="munim-card overflow-hidden p-1.5">
                <SettingsRow
                  icon={<RotateCcw className="h-4 w-4" />}
                  label="Reset Demo Sandbox"
                  meta="Restore seed"
                  onClick={() =>
                    setConfirmModal({
                      kind: 'reset_demo',
                      title: 'Reset Demo Sandbox?',
                      description:
                        'Press and hold to restore sample bills, receivables & bank alerts on this workspace.',
                      holdLabel: resetting ? 'Resetting…' : 'Hold to Reset Demo',
                    })
                  }
                />
                <Divider />
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  className="munim-press flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left text-[13px] font-semibold text-[#C2352B] hover:bg-[#FEF2F2]"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#C2352B]">
                      <LogOut className="h-4 w-4" />
                    </span>
                    Sign Out
                  </span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
              </div>
            </div>
          )}

          {/* Sub-Page 1: Business Profile & GSTIN */}
          {subPage === 'profile' && (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="munim-slide-right munim-card space-y-4 p-5">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Business Name">
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm"
                  />
                </Field>
                <Field label="Legal Name">
                  <input
                    type="text"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm"
                  />
                </Field>
                <Field label="GSTIN (auto-validates checksum)">
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    className="font-code-id w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm uppercase"
                  />
                </Field>
                <Field label="Opening Cash Balance (₹)">
                  <input
                    type="number"
                    min={0}
                    value={openingCashRupees}
                    onChange={(e) => setOpeningCashRupees(e.target.value)}
                    className="font-num w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm"
                  />
                </Field>
                <Field label="GST Filing Frequency">
                  <select
                    value={filingFrequency}
                    onChange={(e) => setFilingFrequency(e.target.value as 'MONTHLY' | 'QRMP')}
                    className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm"
                  >
                    <option value="MONTHLY">Monthly (GSTR-1 / 3B)</option>
                    <option value="QRMP">QRMP (Quarterly)</option>
                  </select>
                </Field>
                <Field label="MSME Udyam Number">
                  <input
                    type="text"
                    value={msmeUdyamNumber}
                    onChange={(e) => setMsmeUdyamNumber(e.target.value.toUpperCase())}
                    className="font-code-id w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm uppercase"
                  />
                </Field>
                <Field label="CA Email">
                  <input
                    type="email"
                    value={caEmail}
                    onChange={(e) => setCaEmail(e.target.value)}
                    className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm"
                  />
                </Field>
                <Field label="Financial Year">
                  <input
                    type="text"
                    value={financialYear}
                    onChange={(e) => setFinancialYear(e.target.value)}
                    className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm"
                  />
                </Field>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="munim-press w-full rounded-2xl bg-[#0F3321] py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Business Profile'}
              </button>
            </form>
          )}

          {/* Sub-Page 2: Gmail & Bank Last-4 Digits */}
          {subPage === 'gmail' && (
            <div className="munim-slide-right space-y-4">
              <div className="munim-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-bold text-[#111714]">
                      Read-Only Gmail &amp; Inbox Sync
                    </h2>
                    <p className="text-xs text-[#6B6559]">
                      Imports PDF bills &amp; matches SPF/DKIM verified bank debit/credit alerts.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={syncingInbox}
                      onClick={() => void handleRunInboxSync()}
                      className="munim-press inline-flex items-center gap-1.5 rounded-full bg-[#0F3321] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingInbox ? 'animate-spin' : ''}`} />
                      {syncingInbox ? 'Syncing…' : 'Sync Now'}
                    </button>
                    {gmailStatus?.oauthConfigured && (
                      <button
                        type="button"
                        onClick={() =>
                          gmailStatus.connection.status === 'connected'
                            ? void disconnectGmail().then(() => onWorkspaceRefresh())
                            : void handleConnectGmail()
                        }
                        className="munim-press rounded-full border border-[#0F3321]/15 bg-[#FAF9F6] px-3.5 py-2 text-xs font-semibold text-[#111714]"
                      >
                        {gmailStatus.connection.status === 'connected'
                          ? 'Disconnect'
                          : 'Connect Gmail'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Add Last-4 Digits */}
                <form onSubmit={(e) => void handleAddDigits(e)} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={bankNameInput}
                    onChange={(e) => setBankNameInput(e.target.value)}
                    placeholder="HDFC Bank"
                    className="min-w-[120px] flex-1 rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3 py-2 text-xs"
                  />
                  <select
                    value={accountKindInput}
                    onChange={(e) => setAccountKindInput(e.target.value as 'bank' | 'card')}
                    className="rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3 py-2 text-xs"
                  >
                    <option value="bank">Bank A/c</option>
                    <option value="card">Card</option>
                  </select>
                  <input
                    type="text"
                    maxLength={4}
                    value={last4Input}
                    onChange={(e) => setLast4Input(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="4821"
                    className="font-code-id w-20 rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={addingDigits || last4Input.length !== 4}
                    className="munim-press inline-flex items-center gap-1 rounded-2xl bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </form>

                {/* Registered Digits List */}
                <div className="space-y-2">
                  {bankAccounts.map((ba) => (
                    <div
                      key={ba.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#0F3321]/[0.07] bg-[#FAF9F6] px-3.5 py-2.5 text-xs"
                    >
                      <span className="flex items-center gap-2.5 font-medium text-[#111714]">
                        {ba.accountKind === 'card' ? (
                          <CreditCard className="h-4 w-4 text-[#C9A55C]" />
                        ) : (
                          <Landmark className="h-4 w-4 text-[#14532D]" />
                        )}
                        {ba.bankName} <strong className="font-code-id">**{ba.last4}</strong>
                        <span className="text-[#6B6559]">({ba.accountKind})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmModal({
                            kind: 'remove_bank',
                            id: ba.id,
                            title: `Remove ${ba.bankName} **${ba.last4}?`,
                            description:
                              'Press and hold to stop matching Gmail bank alerts against these last-4 digits.',
                            holdLabel: 'Hold to Remove',
                          })
                        }
                        aria-label={`Remove ${ba.last4}`}
                        className="rounded-lg p-1.5 text-[#756F63] hover:text-[#C2352B]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {bankAccounts.length === 0 && (
                    <p className="rounded-2xl bg-[#FAF9F6] px-4 py-4 text-center text-xs text-[#6B6559]">
                      No bank/card last-4 digits saved yet.
                    </p>
                  )}
                </div>
              </div>

              {alerts.length > 0 && (
                <div className="munim-card space-y-2.5 p-5">
                  <h3 className="font-display text-sm font-bold text-[#111714]">
                    Recent Verified Bank Alerts
                  </h3>
                  {alerts.map((al) => (
                    <div
                      key={al.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#0F3321]/[0.07] bg-[#FAF9F6] p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#111714]">
                          {al.bankName} **{al.last4} · {al.side}{' '}
                          <span className="font-num">{al.amountFormatted}</span>
                        </div>
                        <div className="truncate text-[11px] text-[#6B6559]">
                          {al.counterparty} · UTR {al.referenceUtr}
                        </div>
                      </div>
                      {al.status === 'MATCHED_PENDING_CONFIRM' ? (
                        <button
                          type="button"
                          onClick={() => void confirmBankAlert(al.id).then(() => onWorkspaceRefresh())}
                          className="rounded-full bg-[#0F3321] px-3 py-1 text-[11px] font-semibold text-white"
                        >
                          Confirm
                        </button>
                      ) : (
                        <span className="text-[10px] font-bold uppercase text-[#15803D]">
                          {al.status}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Sub-Page 3: Voice & Language */}
          {subPage === 'voice' && (
            <div className="munim-slide-right munim-card space-y-4 p-5">
              <Field label="Default Live Voice Persona">
                <select
                  value={defaultVoiceId}
                  onChange={(e) => setDefaultVoiceId(e.target.value)}
                  className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3.5 py-2.5 text-sm"
                >
                  {VOICE_PRESETS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Default Explanation Language">
                <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#0F3321]/10 bg-[#F2F1EC] p-1 text-xs font-semibold">
                  {(
                    [
                      { id: 'hinglish', label: 'Hinglish' },
                      { id: 'en', label: 'English' },
                      { id: 'hi', label: 'Hindi' },
                    ] as const
                  ).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setDefaultLanguage(lang.id)}
                      className={`rounded-xl py-2 transition-colors ${
                        defaultLanguage === lang.id
                          ? 'bg-[#0F3321] text-white'
                          : 'text-[#5D574C]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </Field>
              <div className="space-y-2 rounded-2xl bg-[#FAF9F6] p-3">
                <SettingsToggleRow
                  icon={<Bell className="h-4 w-4" />}
                  label="GST Due Reminders"
                  checked={alertGstDue}
                  onToggle={() => setAlertGstDue((v) => !v)}
                />
                <Divider />
                <SettingsToggleRow
                  icon={<Bell className="h-4 w-4" />}
                  label="Overdue Receivable Alerts"
                  checked={alertOverdue}
                  onToggle={() => setAlertOverdue((v) => !v)}
                />
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveProfile()}
                className="munim-press w-full rounded-2xl bg-[#0F3321] py-3 text-sm font-semibold text-white"
              >
                {saving ? 'Saving…' : 'Save Voice & Alert Preferences'}
              </button>
            </div>
          )}

          {/* Sub-Page 4: Team & CA Access */}
          {subPage === 'team' && (
            <div className="munim-slide-right munim-card space-y-4 p-5">
              <form onSubmit={(e) => void handleInvite(e)} className="grid gap-2.5 sm:grid-cols-12">
                <input
                  type="text"
                  required
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="CA Meera Khanna"
                  className="rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3 py-2 text-xs sm:col-span-4"
                />
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="ca@firm.in"
                  className="rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-3 py-2 text-xs sm:col-span-4"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'accountant' | 'ca' | 'staff')}
                  className="rounded-2xl border border-[#0F3321]/12 bg-[#FAF9F6] px-2.5 py-2 text-xs sm:col-span-2"
                >
                  <option value="ca">CA</option>
                  <option value="accountant">Acct</option>
                  <option value="staff">Staff</option>
                </select>
                <button
                  type="submit"
                  disabled={inviting}
                  className="munim-press inline-flex items-center justify-center gap-1 rounded-2xl bg-[#0F3321] px-3 py-2 text-xs font-semibold text-white sm:col-span-2"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Invite
                </button>
              </form>

              <div className="space-y-2">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#0F3321]/[0.07] bg-[#FAF9F6] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#111714]">{m.name}</div>
                      <div className="truncate text-[11px] text-[#6B6559]">
                        {m.email} · {m.role.toUpperCase()}
                      </div>
                    </div>
                    {m.role !== 'owner' && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmModal({
                            kind: 'remove_member',
                            id: m.id,
                            title: `Remove ${m.name}?`,
                            description: `Press and hold to revoke ${m.role.toUpperCase()} access for ${m.email}.`,
                            holdLabel: 'Hold to Remove Member',
                          })
                        }
                        aria-label={`Remove ${m.name}`}
                        className="rounded-lg p-1.5 text-[#756F63] hover:text-[#C2352B]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sub-Page 5: Compliance Rules */}
          {subPage === 'rules' && (
            <div className="munim-slide-right munim-card space-y-2.5 p-5">
              {rules.map((r) => (
                <div
                  key={r.ruleKey}
                  className="rounded-2xl border border-[#0F3321]/[0.07] bg-[#FAF9F6] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#111714]">{r.title}</span>
                    <span className="rounded-full bg-[#E8F2EC] px-2 py-0.5 text-[10px] font-bold uppercase text-[#0F3321]">
                      {r.status}
                    </span>
                  </div>
                  <p className="mt-1 text-[#5D574C]">{r.value}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <HoldConfirmModal
        open={Boolean(confirmModal)}
        variant="red"
        title={confirmModal?.title ?? ''}
        description={confirmModal?.description ?? ''}
        holdLabel={confirmModal?.holdLabel ?? 'Hold to Confirm'}
        onClose={() => setConfirmModal(null)}
        onConfirm={async () => {
          if (!confirmModal) return;
          const target = confirmModal;
          setConfirmModal(null);
          if (target.kind === 'reset_demo') await onResetDemo();
          else if (target.kind === 'remove_member' && target.id) await handleRemoveMember(target.id);
          else if (target.kind === 'remove_bank' && target.id) await handleRemoveDigits(target.id);
        }}
      />
    </div>
  );
}

function SettingsRow({
  icon,
  label,
  meta,
  metaHighlight,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  meta?: string;
  metaHighlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="munim-press flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left text-[13px] font-medium text-[#111714] hover:bg-[#F2F1EC]"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F2F1EC] text-[#0F3321]">
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-xs">
        {meta && (
          <span className={metaHighlight ? 'font-semibold text-[#C2352B]' : 'text-[#6B6559]'}>
            {meta}
          </span>
        )}
        <ChevronRight className="h-4 w-4 text-[#6B6559] opacity-60" />
      </span>
    </button>
  );
}

function SettingsToggleRow({
  icon,
  label,
  checked,
  onToggle,
}: {
  icon: ReactNode;
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      role="switch"
      aria-checked={checked}
      className="munim-press flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left text-[13px] font-medium text-[#111714] hover:bg-[#F2F1EC]"
    >
      <span className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F2F1EC] text-[#0F3321]">
          {icon}
        </span>
        <span>{label}</span>
      </span>
      <span
        className={`relative flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          checked ? 'bg-[#16A34A]' : 'bg-[#D5D1C7]'
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

function Divider() {
  return <div className="mx-3.5 h-px bg-[#111714]/[0.055]" />;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-[#3D4840]">{label}</label>
      {children}
    </div>
  );
}
