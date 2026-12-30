import { useState } from 'react';
import { ApiError, apiFetch } from '../lib/api';
import { useCooldown } from '../lib/useCooldown';
import type { AuthUser } from '../types';

export interface PendingRegistration {
  registrationId: string;
  email: string;
  resendInSeconds: number;
}

/** The last step of registering: the code from the email. Only the server decides whether it is right. */
export function ConfirmEmailForm({
  pending,
  remember,
  onConfirmed,
  onBack,
}: {
  pending: PendingRegistration;
  remember: boolean;
  onConfirmed: (token: string, user: AuthUser) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState('');
  const [message, setMessage] = useState({ text: '', failed: false });
  const [busy, setBusy] = useState(false);
  const [until] = useState(() => Date.now() + pending.resendInSeconds * 1000);
  const cooldown = useCooldown(until);
  const { registrationId, email } = pending;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage({ text: '', failed: false });
    try {
      await work();
    } catch (err) {
      cooldown.startFrom(err);
      const left = err instanceof ApiError ? Number(err.details.attemptsLeft) : 0;
      const text = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
      setMessage({ text: left > 0 ? `${text} Tries left: ${left}.` : text, failed: true });
    } finally {
      setBusy(false);
    }
  };
  const confirm = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/register/verify', {
        method: 'POST',
        body: JSON.stringify({ email, registrationId, code, remember }),
      });
      onConfirmed(res.token, res.user);
    });
  };
  const resend = () =>
    run(async () => {
      const res = await apiFetch<{ resendInSeconds: number }>('/api/auth/register/resend', {
        method: 'POST',
        body: JSON.stringify({ email, registrationId }),
      });
      cooldown.start(res.resendInSeconds);
      setCode('');
      setMessage({ text: 'A new code was sent. The old one no longer works.', failed: false });
    });

  return (
    <form onSubmit={confirm} className="space-y-3">
      <h2 className="text-base font-semibold text-[#0e3a20]">Confirm your email address</h2>
      <p className="text-sm text-[#4b6353] break-words">
        We sent a 6-digit code to <strong>{email}</strong>. It works for 5 minutes. Check your spam folder too.
      </p>
      <input
        required
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        placeholder="123456"
        aria-label="6-digit code"
        className="w-full min-h-[50px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-xl font-bold tracking-widest tabular-nums"
      />
      {message.text && (
        <p role="alert" className={`text-sm ${message.failed ? 'text-red-700' : 'text-[#15803d]'}`}>{message.text}</p>
      )}
      <button type="submit" disabled={busy || code.length !== 6} className="w-full min-h-[44px] rounded-xl bg-[#15803d] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer">
        Confirm and create account
      </button>
      <div className="flex flex-wrap justify-between gap-2 text-sm text-[#15803d]">
        <button type="button" onClick={resend} disabled={busy || cooldown.left > 0} className="min-h-[44px] underline disabled:no-underline disabled:text-[#4b6353] cursor-pointer">
          {cooldown.left > 0 ? `Send a new code in ${cooldown.left}s` : 'Send a new code'}
        </button>
        <button type="button" onClick={onBack} className="min-h-[44px] underline cursor-pointer">Use another email</button>
      </div>
    </form>
  );
}
