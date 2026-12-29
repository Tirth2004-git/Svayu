import { Lock } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/api';
import type { AuthUser } from '../types';
import { ConfirmEmailForm, type PendingRegistration } from './ConfirmEmailForm';

const INPUT_CLASS = 'w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm';

export function SignInView({
  role = 'patient',
  onSignedIn,
}: {
  role?: 'patient' | 'doctor';
  onSignedIn: (token: string, user: AuthUser) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [code, setCode] = useState<string | null>(null); // null until the server asks for one
  const [pending, setPending] = useState<PendingRegistration | null>(null); // Waits for the code from the email
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'forgot') {
        const sent = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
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
              ? { email, password, ...(code ? { code } : {}) }
              : { name, email, password, role, ...(role === 'doctor' ? { registrationNumber, specialization } : {}) }
          ),
        }
      );
      if (res.twoFactorRequired) return setCode('');
      if (res.verificationRequired) return setPending(res);
      // An admin may use the main form as well. App.tsx opens the admin dashboard.
      const adminOnMainForm = res.user.role === 'admin' && role === 'patient';
      if (res.user.role !== role && !adminOnMainForm) {
        setError(
          role === 'doctor'
            ? 'This is not a doctor account.'
            : 'This is a doctor account. Please sign in from Doctor View.'
        );
        return;
      }
      onSignedIn(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto mt-6 rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
      <div className="flex items-center gap-2 text-[#15803d]">
        <Lock className="w-5 h-5" />
        <h1 className="text-xl font-bold text-[#0e3a20]">
          {role === 'doctor' ? 'Doctor sign-in' : 'Sign in to your health records'}
        </h1>
      </div>
      <p className="text-sm text-[#4b6353]">
        {role === 'doctor'
          ? 'New doctor accounts need admin approval. You can then open the records of patients who add you.'
          : 'Your records are private to your account. In an emergency, call 108 without signing in.'}
      </p>

      <div className="flex gap-2">
        {(['login', 'register'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setCode(null);
              setPending(null);
              setError('');
              setNotice('');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              mode === m ? 'bg-[#15803d] text-white' : 'bg-[#f0fdf4] text-[#4b6353]'
            }`}
          >
            {m === 'login' ? 'Sign In' : 'Create Account'}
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

      {pending && <ConfirmEmailForm pending={pending} onConfirmed={onSignedIn} onBack={() => setPending(null)} />}
      {!pending && <form onSubmit={submit} className="space-y-3">
        {mode === 'register' && (
          <input required minLength={2} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full Name" aria-label="Full Name" className={INPUT_CLASS} />
        )}
        {mode === 'register' && role === 'doctor' && (
          <input required value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} placeholder="Medical council registration number" aria-label="Medical council registration number" className={INPUT_CLASS} />
        )}
        {mode === 'register' && role === 'doctor' && (
          <input maxLength={80} value={specialization} onChange={(e) => setSpecialization(e.target.value)} placeholder="Specialization, such as Cardiology (optional)" aria-label="Specialization (optional)" className={INPUT_CLASS} />
        )}
        <input required type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setCode(null); }} placeholder="Email" aria-label="Email" className={INPUT_CLASS} />
        {mode !== 'forgot' && <input
          required
          type="password"
          minLength={mode === 'register' ? 10 : 1}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === 'register' ? 'Password (10+ characters)' : 'Password'}
          aria-label="Password"
          className={INPUT_CLASS}
        />}
        {mode === 'login' && code !== null && (
          <div>
            <input required autoFocus autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code from your authenticator app" aria-label="Code from your authenticator app" className={INPUT_CLASS} />
            <p className="mt-1 text-xs text-[#4b6353]">Lost your phone? Enter one of your recovery codes.</p>
          </div>
        )}
        <button type="submit" disabled={busy} className="w-full min-h-[44px] rounded-xl bg-[#15803d] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer">
          {mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Email me a reset link'}
        </button>
        {mode === 'login' && (
          <button
            type="button"
            onClick={() => {
              setMode('forgot');
              setError('');
            }}
            className="text-sm text-[#15803d] underline cursor-pointer"
          >
            Forgot your password?
          </button>
        )}
      </form>}
    </div>
  );
}
