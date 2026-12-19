/**
 * Feature: Workspace Settings, Gmail & Bank Last-4 Digits, Team & Rules (`components/SettingsView.tsx`)
 */
import {
  Bell,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Landmark,
  LogOut,
  MailCheck,
  Menu,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Volume2,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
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

export const VOICE_PRESETS = [
  { id: 'en-in-advisor-3', label: 'Kabir · Everyday CFO (Hinglish)' },
  { id: 'en-in-advisor-12', label: 'Raghu · Senior Munim-ji (Hinglish)' },
  { id: 'hi-in-advisor-12', label: 'Meera · Delhi Hindi (Warm)' },
  { id: 'en-in-advisor-5', label: 'Dev · Calm Counsel (Hinglish)' },
] as const;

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
}: SettingsViewProps) {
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
  const [defaultVoiceId, setDefaultVoiceId] = useState(profile?.defaultVoiceId ?? 'en-in-advisor-3');
  const [alertHighRisk, setAlertHighRisk] = useState(profile?.alertPreferences.highRiskBills ?? true);
  const [alertGstDue, setAlertGstDue] = useState(profile?.alertPreferences.gstDueReminders ?? true);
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

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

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

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaveMsg(null);
    setSaving(true);
    try {
      const cashNum = Math.max(0, Number.parseInt(openingCashRupees.replace(/[^\d]/g, '') || '0', 10));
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
      setSaveMsg('Settings saved. GST home state & cash forecast updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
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
        `Inbox synced: ${res.summary.bankAlertsParsed} bank alerts matched, ${res.summary.attachmentsImported} supplier bills imported, ${res.summary.rejectedSecurityCount} spoofed/injected emails blocked.`,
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not invite member.');
    } finally {
      setInviting(false);
    }
  };

  const handleRemove = async (memberId: string) => {
    setError(null);
    try {
      const res = await removeTeamMember(memberId);
      onMembersChanged(res.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#F6F5F1]">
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
          <h1 className="font-display truncate text-xl font-semibold text-[#0F3321]">Settings</h1>
        </div>

        <button
          type="button"
          onClick={() => void onLogout()}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#DFD5C2] bg-[#F4EFE6] px-3 py-1.5 text-xs font-semibold text-[#161B17] hover:bg-[#EAE1D0]"
        >
          <LogOut className="h-3.5 w-3.5 text-[#5D574C]" />
          <span>Sign out</span>
        </button>
      </header>

      <div className="munim-scroll flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:pb-8">
        <div className="mx-auto max-w-4xl space-y-5">
          {error && (
            <div className="rounded-2xl border border-[#F5C6C3] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B3261E]">
              {error}
            </div>
          )}
          {saveMsg && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#15803D]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{saveMsg}</span>
            </div>
          )}

          {/* Signed-in identity strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] px-5 py-4">
            <div>
              <div className="text-sm font-bold text-[#161B17]">{user?.name || 'Owner'}</div>
              <div className="text-xs text-[#5D574C]">
                {user?.email || 'signed in'} · Role:{' '}
                <span className="font-semibold uppercase text-[#14532D]">{user?.role || 'owner'}</span>
              </div>
            </div>
            <div className="font-mono-tabular rounded-full bg-[#EFE9DC] px-3 py-1 text-xs text-[#3D4840]">
              State {profile?.homeStateCode || '07'} · PAN {profile?.pan || 'Unset'}
            </div>
          </div>

          {/* 0. Clyve v3-Modeled Gmail Inbox & Bank/Card Last-4 Digits */}
          <div className="space-y-4 rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
                  <MailCheck className="h-4 w-4 text-[#14532D]" />
                  <span>Gmail Inbox &amp; Bank/Card Last-4 Digits</span>
                </div>
                <p className="mt-0.5 text-xs text-[#6B6559]">
                  Auto-imports supplier PDF bills and matches bank NEFT/IMPS/UPI alerts by last-4 digits (SPF/DKIM verified).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {gmailStatus?.connection.status === 'connected' ? (
                  <button
                    type="button"
                    onClick={() => void disconnectGmail().then(() => onWorkspaceRefresh())}
                    className="rounded-xl border border-[#DFD5C2] px-3 py-1.5 text-xs font-semibold text-[#5D574C] hover:bg-[#EAE1D0]"
                  >
                    Disconnect Gmail
                  </button>
                ) : (
                  gmailStatus?.oauthConfigured && (
                    <button
                      type="button"
                      onClick={() => void handleConnectGmail()}
                      className="rounded-xl border border-[#14532D] bg-[#E8EFE9] px-3 py-1.5 text-xs font-semibold text-[#0F3321] hover:bg-[#DCE9DF]"
                    >
                      Connect Gmail OAuth
                    </button>
                  )
                )}
                <button
                  type="button"
                  disabled={syncingInbox}
                  onClick={() => void handleRunInboxSync()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F3321] px-3.5 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:bg-[#14532D] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingInbox ? 'animate-spin' : ''}`} />
                  <span>{syncingInbox ? 'Syncing…' : 'Sync Business Inbox'}</span>
                </button>
              </div>
            </div>

            {/* Registered Last-4 Bank/Card Pills */}
            <div className="flex flex-wrap gap-2">
              {(gmailStatus?.bankAccounts ?? []).map((acct) => (
                <div
                  key={acct.id}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#E2D9C8] bg-[#FAF6EE] px-3 py-1.5 text-xs"
                >
                  {acct.accountKind === 'card' ? (
                    <CreditCard className="h-3.5 w-3.5 text-[#14532D]" />
                  ) : (
                    <Landmark className="h-3.5 w-3.5 text-[#14532D]" />
                  )}
                  <span className="font-semibold text-[#161B17]">{acct.bankName}</span>
                  <span className="font-mono-tabular text-[#3D4840]">**{acct.last4}</span>
                  <button
                    type="button"
                    onClick={() => void handleRemoveDigits(acct.id)}
                    aria-label={`Remove ${acct.bankName} ${acct.last4}`}
                    className="rounded p-0.5 text-[#756F63] hover:text-[#B3261E]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>

            {/* Add Bank/Card Digits Form */}
            <form onSubmit={(e) => void handleAddDigits(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={bankNameInput}
                onChange={(e) => setBankNameInput(e.target.value)}
                placeholder="Bank name (e.g. HDFC Bank)"
                className="rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-xs focus:border-[#14532D] focus:outline-none"
              />
              <select
                value={accountKindInput}
                onChange={(e) => setAccountKindInput(e.target.value as 'bank' | 'card')}
                className="rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-xs focus:border-[#14532D] focus:outline-none"
              >
                <option value="bank">Bank Account</option>
                <option value="card">Corporate Card</option>
              </select>
              <input
                type="text"
                maxLength={4}
                inputMode="numeric"
                required
                value={last4Input}
                onChange={(e) => setLast4Input(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                placeholder="Last 4 digits (e.g. 5519)"
                className="font-mono-tabular rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-xs focus:border-[#14532D] focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingDigits || last4Input.length !== 4}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#14532D] bg-[#E8EFE9] px-3 py-2 text-xs font-semibold text-[#0F3321] hover:bg-[#DCE9DF] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Digits
              </button>
            </form>

            {/* Recent Synced Bank Alerts */}
            {(gmailStatus?.alerts ?? []).length > 0 && (
              <div className="space-y-1.5 border-t border-[#EAE1D0] pt-3">
                <div className="text-[11px] font-bold text-[#3D4840]">Recent Verified Bank Alerts</div>
                {(gmailStatus?.alerts ?? []).slice(0, 4).map((al) => (
                  <div
                    key={al.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAE1D0] bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#161B17]">
                        {al.bankName} **{al.last4} · {al.side}
                      </span>{' '}
                      <span className="text-[#5D574C]">
                        {al.counterparty} · <span className="font-mono-tabular">UTR {al.referenceUtr}</span>
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`tabular-nums font-bold ${
                          al.side === 'CREDIT' ? 'text-[#15803D]' : 'text-[#161B17]'
                        }`}
                      >
                        {al.amountFormatted}
                      </span>
                      {al.side === 'CREDIT' && al.status === 'MATCHED_PENDING_CONFIRM' ? (
                        <button
                          type="button"
                          onClick={() =>
                            void confirmBankAlert(al.id).then(() => onWorkspaceRefresh())
                          }
                          className="rounded-lg bg-[#0F3321] px-2.5 py-1 text-[11px] font-semibold text-[#F5EFE6]"
                        >
                          Confirm Paid
                        </button>
                      ) : (
                        <span className="rounded-full bg-[#F4EFE6] px-2 py-0.5 text-[10px] font-semibold text-[#5D574C]">
                          {al.status}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 1. Business Details, Tax, Voice & Alerts Form */}
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="space-y-4 rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
              <Building2 className="h-4 w-4 text-[#14532D]" />
              <span>Business Identity &amp; GST Configuration</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">Business Name</label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">Legal Entity Name</label>
                <input
                  type="text"
                  required
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">
                  Business GSTIN (validated mod-36; sets Home State)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  className="font-mono-tabular w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm uppercase focus:border-[#14532D] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">Opening Cash Balance (₹)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={openingCashRupees}
                  onChange={(e) => setOpeningCashRupees(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#14532D] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">Financial Year</label>
                <input
                  type="text"
                  value={financialYear}
                  onChange={(e) => setFinancialYear(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">GST Filing Frequency</label>
                <select
                  value={filingFrequency}
                  onChange={(e) => setFilingFrequency(e.target.value as 'MONTHLY' | 'QRMP')}
                  className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
                >
                  <option value="MONTHLY">Monthly (GSTR-1 + GSTR-3B)</option>
                  <option value="QRMP">Quarterly (QRMP Scheme)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">Udyam MSME Number</label>
                <input
                  type="text"
                  value={msmeUdyamNumber}
                  onChange={(e) => setMsmeUdyamNumber(e.target.value.toUpperCase())}
                  className="font-mono-tabular w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">CA Email</label>
                <input
                  type="email"
                  value={caEmail}
                  onChange={(e) => setCaEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-[#EAE1D0] pt-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[#161B17]">
                <Volume2 className="h-4 w-4 text-[#14532D]" />
                <span>Default Voice &amp; Language</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#3D4840]">Voice Advisor</label>
                  <select
                    value={defaultVoiceId}
                    onChange={(e) => setDefaultVoiceId(e.target.value)}
                    className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
                  >
                    {VOICE_PRESETS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#3D4840]">Reply Language</label>
                  <select
                    value={defaultLanguage}
                    onChange={(e) =>
                      setDefaultLanguage(e.target.value as 'hinglish' | 'en' | 'hi')
                    }
                    className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
                  >
                    <option value="hinglish">Hinglish (Hindi + English mix)</option>
                    <option value="en">Indian English</option>
                    <option value="hi">Hindi</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="border-t border-[#EAE1D0] pt-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[#161B17]">
                <Bell className="h-4 w-4 text-[#14532D]" />
                <span>Alert Preferences</span>
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-medium text-[#252B26]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={alertHighRisk}
                    onChange={(e) => setAlertHighRisk(e.target.checked)}
                    className="h-4 w-4 accent-[#14532D]"
                  />
                  High-risk supplier bills
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={alertGstDue}
                    onChange={(e) => setAlertGstDue(e.target.checked)}
                    className="h-4 w-4 accent-[#14532D]"
                  />
                  GSTR-1 / GSTR-3B due dates
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={alertOverdue}
                    onChange={(e) => setAlertOverdue(e.target.checked)}
                    className="h-4 w-4 accent-[#14532D]"
                  />
                  Overdue customer receivables
                </label>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0F3321] px-5 py-2 text-sm font-semibold text-[#F5EFE6] hover:bg-[#14532D] disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Business Settings'}
              </button>
            </div>
          </form>

          {/* 2. Team & Read-Only CA Access */}
          <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
              <Users className="h-4 w-4 text-[#14532D]" />
              <span>Team &amp; Read-Only CA Access</span>
            </div>

            <div className="mt-3 space-y-2">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[#EAE1D0] bg-[#FAF6EE] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#161B17]">
                      {m.name}{' '}
                      <span className="ml-1.5 rounded-full bg-[#E8EFE9] px-2 py-0.5 text-[10px] font-bold uppercase text-[#14532D]">
                        {m.role}
                      </span>
                    </div>
                    <div className="truncate text-[#5D574C]">
                      {m.email} · {m.status}
                    </div>
                  </div>
                  {m.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => void handleRemove(m.id)}
                      aria-label={`Remove ${m.name}`}
                      className="rounded-lg p-1.5 text-[#B3261E] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={(e) => void handleInvite(e)} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input
                type="text"
                required
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Member or CA name"
                className="rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-xs focus:border-[#14532D] focus:outline-none"
              />
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="ca@firm.in"
                className="rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-xs focus:border-[#14532D] focus:outline-none"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'accountant' | 'ca' | 'staff')}
                className="rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-xs focus:border-[#14532D] focus:outline-none"
              >
                <option value="ca">CA (Read-Only)</option>
                <option value="accountant">Accountant</option>
                <option value="staff">Staff</option>
              </select>
              <button
                type="submit"
                disabled={inviting}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F3321] px-3 py-2 text-xs font-semibold text-[#F5EFE6] disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Invite
              </button>
            </form>
          </div>

          {/* 3. Versioned Effective-Dated Compliance Rules */}
          <div className="rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#161B17]">
              <ShieldCheck className="h-4 w-4 text-[#14532D]" />
              <span>Active Statutory Compliance Rule Packs</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {rules.map((r) => (
                <div
                  key={r.ruleKey}
                  className="rounded-2xl border border-[#EAE1D0] bg-[#FAF6EE] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#161B17]">{r.title}</span>
                    <span className="rounded-full bg-[#E6F2EA] px-2 py-0.5 text-[10px] font-bold uppercase text-[#14532D]">
                      {r.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[#3D4840]">{r.value}</div>
                  <div className="font-mono-tabular mt-1 text-[11px] text-[#756F63]">
                    Effective {r.effectiveFrom}
                    {r.effectiveTo ? ` -> ${r.effectiveTo}` : ' onward'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 4. Mobile App APK & Safe Demo Reset */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DFD5C2] bg-[#FDFBF7] p-5">
            <a
              href="/munim-app.apk"
              download="munim-app.apk"
              className="inline-flex items-center gap-2 rounded-xl border border-[#14532D] bg-[#E8F2EC] px-4 py-2 text-xs font-semibold text-[#0F3321] hover:bg-[#DCECE2]"
            >
              <Download className="h-4 w-4" />
              Download Android APK
            </a>

            {!confirmResetOpen ? (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD5C2] px-3.5 py-2 text-xs font-semibold text-[#5D574C] hover:bg-[#EAE1D0]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset demo workspace…
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-[#F5C6C3] bg-[#FEF2F2] px-3 py-2 text-xs">
                <span className="font-medium text-[#B3261E]">
                  Clear uploaded bills &amp; restore 4 demo bills?
                </span>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={async () => {
                    await onResetDemo();
                    setConfirmResetOpen(false);
                  }}
                  className="rounded-lg bg-[#B3261E] px-2.5 py-1 font-semibold text-white disabled:opacity-50"
                >
                  {resetting ? 'Resetting…' : 'Confirm reset'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="rounded-lg px-2 py-1 font-medium text-[#5D574C]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
