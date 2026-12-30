import { Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { AuthUser, Language } from '../types';
import { ConfirmEmailForm, type PendingRegistration } from './ConfirmEmailForm';
import { RememberMe } from './RememberMe';

const INPUT_CLASS = 'w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm';

const BUTTON = {
  login: ['Sign In', 'Signing in…'],
  register: ['Create Account', 'Creating your account…'],
  forgot: ['Email me a reset link', 'Sending…'],
} as const;

/** The one sign-in form, for every account. The server says whose account it is, and App.tsx opens the right dashboard. */
export function SignInView({
  language = 'en',
  onSignedIn,
}: {
  language?: Language;
  onSignedIn: (token: string, user: AuthUser) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isDoctor, setIsDoctor] = useState(false);
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [code, setCode] = useState<string | null>(null); // null until the server asks for one
  const [pending, setPending] = useState<PendingRegistration | null>(null); // Waits for the code from the email
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // Counts at once, unlike state, so a double click sends one request

  const changeMode = (next: typeof mode) => {
    setMode(next);
    setCode(null);
    setPending(null);
    setShowPassword(false);
    setError('');
    setNotice('');
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending.current) return;
    // What the fields show. A browser can fill in a saved password without telling React
    const shown = new FormData(e.currentTarget);
    const typed = { email: String(shown.get('email') ?? '').trim(), password: String(shown.get('password') ?? '') };
    setEmail(typed.email);
    setPassword(typed.password);
    setError('');
    setNotice('');
    sending.current = true;
    setBusy(true);
    try {
      if (mode === 'forgot') {
        const sent = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: typed.email }),
        });
        setNotice(sent.message);
        return;
      }
      const res = await apiFetch<
        { token: string; user: AuthUser; twoFactorRequired?: boolean; verificationRequired?: boolean } & PendingRegistration
      >(
        mode === 'login' ? '/api/auth/login' : '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(
            mode === 'login'
              ? { ...typed, remember, ...(code ? { code } : {}) }
              : { name, ...typed, remember, ...(isDoctor ? { role: 'doctor', registrationNumber, specialization } : {}) }
          ),
        }
      );
      if (res.twoFactorRequired) return setCode('');
      if (res.verificationRequired) return setPending(res);
      onSignedIn(res.token, res.user);
    } catch (err) {
      // fetch itself fails with a TypeError when there is no connection
      if (err instanceof TypeError) setError('Could not reach the server. Check your internet connection and try again.');
      else setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto mt-6 rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
      <div className="flex items-center gap-2 text-[#15803d]">
        <Lock className="w-5 h-5" />
        <h1 className="text-xl font-bold text-[#0e3a20]">Sign in to Svayu</h1>
      </div>
      <p className="text-sm text-[#4b6353]">
        Your records are private to your account. In an emergency, call 108 without signing in.
      </p>

      <div className="flex gap-2">
        {(['login', 'register'] as const).map((m) => (
          <button
            key={m}
            type="button"
            disabled={busy}
            aria-pressed={mode === m}
            onClick={() => changeMode(m)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              mode === m ? 'bg-[#15803d] text-white' : 'bg-[#f0fdf4] text-[#4b6353]'
            }`}
          >
            {m === 'login' ? 'I have an account' : 'Create Account'}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="text-sm text-[#15803d] bg-[#f0fdf4] border border-[#dce6df] rounded-xl px-3 py-2">
          {notice}
        </p>
      )}

      {pending && <ConfirmEmailForm pending={pending} remember={remember} onConfirmed={onSignedIn} onBack={() => setPending(null)} />}
      {!pending && <form onSubmit={submit} aria-busy={busy} className="space-y-3">
        {mode === 'register' && (
          <input required minLength={2} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full Name" aria-label="Full Name" className={INPUT_CLASS} />
        )}
        {mode === 'register' && (
          <label className="flex items-center gap-2.5 text-sm text-[#112217] cursor-pointer">
            <input type="checkbox" checked={isDoctor} onChange={(e) => setIsDoctor(e.target.checked)} className="w-5 h-5 shrink-0 accent-[#15803d]" />
            I am a doctor
          </label>
        )}
        {mode === 'register' && isDoctor && (
          <>
            <p className="text-xs text-[#4b6353]">
              New doctor accounts need admin approval. You can then open the records of patients who add you.
            </p>
            <input required value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} placeholder="Medical council registration number" aria-label="Medical council registration number" className={INPUT_CLASS} />
            <input maxLength={80} value={specialization} onChange={(e) => setSpecialization(e.target.value)} placeholder="Specialization, such as Cardiology (optional)" aria-label="Specialization (optional)" className={INPUT_CLASS} />
          </>
        )}
        <input required name="email" type="email" autoComplete={mode === 'login' ? 'username' : 'email'} value={email} onChange={(e) => { setEmail(e.target.value); setCode(null); }} placeholder="Email" aria-label="Email" className={INPUT_CLASS} />
        {mode !== 'forgot' && (
          <div className="relative">
            <input
              required
              name="password"
              type={showPassword ? 'text' : 'password'}
              minLength={mode === 'register' ? 10 : 1}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Password (10+ characters)' : 'Password'}
              aria-label="Password"
              className={`${INPUT_CLASS} pr-12`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-[#4b6353] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        )}
        {mode === 'login' && code !== null && (
          <div>
            <input required autoFocus autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code from your authenticator app" aria-label="Code from your authenticator app" className={INPUT_CLASS} />
            <p className="mt-1 text-xs text-[#4b6353]">Lost your phone? Enter one of your recovery codes.</p>
          </div>
        )}
        {mode !== 'forgot' && <RememberMe checked={remember} onChange={setRemember} language={language} />}
        <button type="submit" disabled={busy} className="w-full min-h-[44px] rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          {BUTTON[mode][busy ? 1 : 0]}
        </button>
        {mode === 'login' && (
          <button type="button" disabled={busy} onClick={() => changeMode('forgot')} className="text-sm text-[#15803d] underline cursor-pointer">
            Forgot your password?
          </button>
        )}
      </form>}
    </div>
  );
}
