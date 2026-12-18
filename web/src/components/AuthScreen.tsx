/**
 * Feature: Workspace Sign-In & Business Registration Screen (`components/AuthScreen.tsx`)
 * Use Cases:
 * - Replaces spoofable `?ws=` workspace URLs with real signed HttpOnly session auth.
 * - Supports email/password sign-in, creating a brand-new isolated business workspace
 *   (with server-side GSTIN validation), or 1-tap Demo Business sign-in.
 */
import { ArrowRight, Building2, Lock } from 'lucide-react';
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

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [gstin, setGstin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#F5EFE6] px-4 py-8 text-[#161B17]">
      <div className="w-full max-w-md rounded-3xl border border-[#DFD5C2] bg-[#FBF8F3] p-6 shadow-sm sm:p-8">
        <div className="flex flex-col items-center text-center">
          <MunimMark size={52} />
          <h1 className="font-display mt-4 text-3xl font-semibold text-[#14532D]">Munim</h1>
          <p className="mt-1 text-xs text-[#5D574C]">
            Voice-first Indian business ledger · Verify bills, GST &amp; dues before payout
          </p>
        </div>

        <div className="mt-6 mb-4 grid grid-cols-2 rounded-xl border border-[#DFD5C2] bg-[#F5EFE6] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-1.5 transition-colors ${
              mode === 'login' ? 'bg-[#14532D] text-[#F5EFE6]' : 'text-[#5D574C]'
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
            className={`rounded-lg py-1.5 transition-colors ${
              mode === 'register' ? 'bg-[#14532D] text-[#F5EFE6]' : 'text-[#5D574C]'
            }`}
          >
            Create Business
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-[#F5C6C3] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B3261E]">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">Your Name</label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Rajesh Verma"
                  className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm text-[#161B17] focus:border-[#14532D] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">
                  Business Name
                </label>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#756F63]" />
                  <input
                    type="text"
                    required
                    autoComplete="organization"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Verma Industrial Supplies"
                    className="w-full rounded-xl border border-[#DFD5C2] bg-white py-2 pl-9 pr-3 text-sm text-[#161B17] focus:border-[#14532D] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#3D4840]">
                  GSTIN (optional — auto-sets Home State &amp; PAN)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="07AAACB5343E1Z5"
                  className="font-mono-tabular w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm uppercase text-[#161B17] focus:border-[#14532D] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#3D4840]">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@business.in"
              className="w-full rounded-xl border border-[#DFD5C2] bg-white px-3 py-2 text-sm text-[#161B17] focus:border-[#14532D] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#3D4840]">
              Password {mode === 'register' ? '(min 8 chars)' : ''}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#756F63]" />
              <input
                type="password"
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#DFD5C2] bg-white py-2 pl-9 pr-3 text-sm text-[#161B17] focus:border-[#14532D] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#14532D] py-2.5 text-sm font-semibold text-[#F5EFE6] transition-colors hover:bg-[#1B5E3A] disabled:opacity-50"
          >
            {busy
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Workspace & Start'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-[11px] font-medium text-[#756F63]">
          <span className="h-px flex-1 bg-[#E4DBCA]" />
          <span>or explore sandbox</span>
          <span className="h-px flex-1 bg-[#E4DBCA]" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDemoLogin()}
          className="flex w-full items-center justify-between rounded-2xl border border-[#14532D]/40 bg-[#E8F2EC] px-4 py-2.5 text-left text-xs font-semibold text-[#14532D] transition-colors hover:bg-[#DCECE2] disabled:opacity-50"
        >
          <span>Open shared demo sandbox (Kamal Hardware)</span>
          <ArrowRight className="h-4 w-4 shrink-0" />
        </button>
      </div>
    </div>
  );
}
