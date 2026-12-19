/**
 * Feature: Editorial 2-Column Workspace Sign-In, Registration & Judge Demo Access (`components/AuthScreen.tsx`)
 */
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  Download,
  Lock,
  MailCheck,
  Mic,
  ShieldCheck,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import {
  type AuthMeResponse,
  loginWithEmail,
  registerAccount,
  signInDemo,
} from '../lib/api';
import { MunimMark } from './MunimMark';

interface AuthScreenProps {
  onAuthenticated: (auth: AuthMeResponse) => void;
}

const DEMO_EMAIL = 'ishaan@nasirelectricals.in';
const DEMO_CODE_HINT = 'Munim#915D485C';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [gstin, setGstin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'email' | 'pass' | null>(null);

  const copyText = (value: string, field: 'email' | 'pass') => {
    void navigator.clipboard?.writeText(value);
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(null), 1600);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const auth =
        mode === 'login'
          ? await loginWithEmail({ email, password })
          : await registerAccount({
              name,
              email,
              password,
              businessName,
              ...(gstin.trim() ? { gstin: gstin.trim() } : {}),
            });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const auth = await signInDemo();
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open demo business.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center overflow-x-hidden bg-[#F6F5F1] px-4 py-8 text-[#111714]">
      <div className="munim-rise grid w-full max-w-4xl overflow-hidden rounded-[32px] border border-[#111714]/[0.07] bg-white shadow-[0_22px_56px_rgba(15,51,33,0.08)] lg:grid-cols-12">
        {/* Desktop Left Editorial Brand Panel */}
        <div className="munim-hero-forest hidden flex-col justify-between p-8 text-[#F5EFE6] lg:col-span-5 lg:flex">
          <div>
            <div className="flex items-center gap-3">
              <MunimMark size={40} variant="ivory" />
              <span className="font-display text-2xl font-semibold">Munim</span>
            </div>
            <h2 className="font-display mt-8 text-[28px] leading-tight font-semibold text-[#F5EFE6]">
              Stop a bad supplier bill before money leaves the bank.
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-[#CDE5D4]">
              Code verifies in integer paise. Gemini 4 explains in Hindi or English. You make the final payment call.
            </p>
          </div>

          <div className="space-y-3 border-t border-white/15 pt-5 text-xs text-[#E5F2E8]">
            <div className="flex items-start gap-2.5">
              <Mic className="mt-0.5 h-4 w-4 shrink-0 text-[#C8F05E]" />
              <span>Gemini 4 Live Voice, Camera &amp; Screenshare verification</span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#C8F05E]" />
              <span>Pure-code BigInt paise math &amp; prompt-injection shield</span>
            </div>
            <div className="flex items-start gap-2.5">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#C8F05E]" />
              <span>Gmail PDF import &amp; last-4 bank UTR duplicate shield</span>
            </div>

            <a
              href="/munim-app.apk"
              download="munim-app.apk"
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-[#F5EFE6] backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              <Download className="h-3.5 w-3.5 text-[#C8F05E]" />
              Download Signed Android APK
            </a>
          </div>
        </div>

        {/* Right Sign-In / Registration Panel */}
        <div className="p-6 sm:p-8 lg:col-span-7">
          <div className="flex flex-col items-center text-center lg:hidden">
            <MunimMark size={50} />
            <h1 className="font-display mt-3 text-3xl font-semibold text-[#0F3321]">Munim</h1>
            <p className="mt-1 text-xs text-[#666055]">
              Voice &amp; camera payment shield for Indian businesses
            </p>
          </div>

          <div className="mt-5 mb-4 grid grid-cols-2 rounded-full border border-[#0F3321]/10 bg-[#F4EFE6] p-1 text-xs font-semibold lg:mt-0">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-full py-2 transition-colors ${
                mode === 'login' ? 'bg-[#0F3321] text-[#F5EFE6]' : 'text-[#5D574C]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`rounded-full py-2 transition-colors ${
                mode === 'register' ? 'bg-[#0F3321] text-[#F5EFE6]' : 'text-[#5D574C]'
              }`}
            >
              Create Business
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl border border-[#F5C6C3] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B3261E]">
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {mode === 'register' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#344038]">Your Name</label>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Rajesh Verma"
                    className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#141A16] focus:border-[#14532D] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#344038]">
                    Business Name
                  </label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#756F63]" />
                    <input
                      type="text"
                      required
                      autoComplete="organization"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Verma Industrial Supplies"
                      className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF8F4] py-2.5 pl-10 pr-3 text-sm text-[#141A16] focus:border-[#14532D] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#344038]">
                    GSTIN (optional — editable in 3-step setup)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder="07AAACN7284E1ZF"
                    className="font-mono-tabular w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF8F4] px-3.5 py-2.5 text-sm uppercase text-[#141A16] focus:border-[#14532D] focus:bg-white focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[#344038]">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@business.in"
                className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#141A16] focus:border-[#14532D] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#344038]">
                Password {mode === 'register' ? '(min 8 chars)' : ''}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#756F63]" />
                <input
                  type="password"
                  required
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-2xl border border-[#0F3321]/12 bg-[#FAF8F4] py-2.5 pl-10 pr-3 text-sm text-[#141A16] focus:border-[#14532D] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-2xl bg-[#0F3321] py-3 text-sm font-semibold text-[#F5EFE6] transition-colors hover:bg-[#14532D] disabled:opacity-50"
            >
              {busy
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Workspace & Start Setup'}
            </button>
          </form>

          {/* Compact Judge Demo Access Card */}
          <div className="mt-5 rounded-[22px] border border-[#0F3321]/12 bg-[#F2F7F3] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F3321]">
                Judge &amp; Reviewer Demo Access
              </span>
              <span className="rounded-full bg-[#C8F05E] px-2 py-0.5 text-[10px] font-bold text-[#0F3321]">
                Bank Alerts Ready
              </span>
            </div>

            <div className="mt-2.5 grid gap-1.5 text-[11px] sm:grid-cols-12">
              <button
                type="button"
                onClick={() => copyText(DEMO_EMAIL, 'email')}
                className="munim-press flex items-center justify-between gap-2 rounded-xl border border-[#0F3321]/10 bg-white px-3 py-1.5 text-left hover:bg-[#FAF9F6] sm:col-span-7"
              >
                <span className="font-code-id text-[11px] text-[#111714]">{DEMO_EMAIL}</span>
                {copiedField === 'email' ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0 text-[#756F63]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => copyText(DEMO_CODE_HINT, 'pass')}
                className="munim-press flex items-center justify-between gap-2 rounded-xl border border-[#0F3321]/10 bg-white px-3 py-1.5 text-left hover:bg-[#FAF9F6] sm:col-span-5"
              >
                <span className="font-code-id text-[11px] text-[#111714]">{DEMO_CODE_HINT}</span>
                {copiedField === 'pass' ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0 text-[#756F63]" />
                )}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDemoLogin()}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F3321] px-4 py-2 text-xs font-semibold text-[#F5EFE6] transition-colors hover:bg-[#14532D] disabled:opacity-50"
              >
                <span>Open 1-Tap Live Demo</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
              <a
                href="/munim-app.apk"
                download="munim-app.apk"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#0F3321]/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F3321] hover:bg-[#FAF8F4] lg:hidden"
              >
                <Download className="h-3.5 w-3.5" />
                APK
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
