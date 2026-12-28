import { useState } from 'react';
import { apiFetch } from '../lib/api';

/** Opened from the link in a password reset email. */
export function ResetPasswordView({ token, onDone }: { token: string; onDone: (message: string) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiFetch('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
      onDone('Your password was changed. Please sign in with the new one.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change your password');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="max-w-md mx-auto mt-6 rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4"
    >
      <h1 className="text-xl font-bold text-[#0e3a20]">Choose a new password</h1>
      {error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
          {error}
        </p>
      )}
      <input
        required
        type="password"
        minLength={10}
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="New password (10+ characters)"
        aria-label="New password"
        className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
      />
      <button
        type="submit"
        disabled={busy}
        className="w-full min-h-[44px] rounded-xl bg-[#15803d] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
      >
        Save password
      </button>
      <button type="button" onClick={() => onDone('')} className="text-sm text-[#15803d] underline cursor-pointer">
        Cancel
      </button>
    </form>
  );
}
