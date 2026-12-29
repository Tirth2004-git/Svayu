import { BadgeCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch } from '../../lib/api';
import type { ProfileText } from '../../lib/profileI18n';
import { useCooldown } from '../../lib/useCooldown';
import { CodeField, messageOf, Modal, type Notify, PRIMARY, SECONDARY } from './ui';

interface Status {
  verified: boolean;
  available: boolean;
}

/** Shows whether the email address is verified, and verifies it with a code sent there. */
export function EmailVerification({ email, t, notify }: { email: string; t: ProfileText; notify: Notify }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({ text: '', failed: false });
  const cooldown = useCooldown();

  useEffect(() => {
    apiFetch<Status>('/api/account/email').then(setStatus, () => {}); // Without an answer no status is claimed
  }, []);

  const send = async () => {
    setBusy(true);
    setCode('');
    try {
      const sent = await apiFetch<{ resendInSeconds: number }>('/api/account/email/send-code', { method: 'POST', body: '{}' });
      cooldown.start(sent.resendInSeconds);
      setNote({ text: open ? t.codeSentAgain : '', failed: false });
      setOpen(true);
    } catch (err) {
      cooldown.startFrom(err);
      if (open) setNote({ text: messageOf(err, t.failed), failed: true });
      else notify(messageOf(err, t.failed), 'error');
    } finally {
      setBusy(false);
    }
  };
  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // The page's own form is around this one in React
    setBusy(true);
    try {
      setStatus(await apiFetch<Status>('/api/account/email/confirm', { method: 'POST', body: JSON.stringify({ code: code.trim() }) }));
      setOpen(false);
      notify(t.emailVerified);
    } catch (err) {
      setNote({ text: messageOf(err, t.failed), failed: true });
    } finally {
      setBusy(false);
    }
  };

  if (!status) return null;
  if (status.verified) {
    return (
      <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#dcfce7] px-2.5 py-1 text-xs font-medium text-[#14532d]">
        <BadgeCheck className="w-4 h-4" /> {t.verified}
      </p>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900">{t.notVerified}</span>
      {status.available ? (
        <button type="button" onClick={cooldown.left > 0 ? () => setOpen(true) : send} disabled={busy} className={SECONDARY}>{busy && !open ? t.loading : t.verifyEmail}</button>
      ) : (
        <span className="text-xs text-[#4b6353]">{t.emailUnavailable}</span>
      )}
      {open &&
        createPortal(
          <Modal title={t.emailCodeTitle} onClose={() => setOpen(false)}>
            <form onSubmit={confirm} className="space-y-4">
              <p className="text-sm break-words">{t.emailCodeSent(email)}</p>
              <CodeField label={t.code} value={code} onChange={setCode} />
              {note.text && <p role="alert" className={`text-sm ${note.failed ? 'text-red-700' : 'text-[#15803d]'}`}>{note.text}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={send} disabled={busy || cooldown.left > 0} className={SECONDARY}>{t.sendAgain}{cooldown.left > 0 ? ` (${cooldown.left})` : ''}</button>
                <button type="button" onClick={() => setOpen(false)} className={SECONDARY}>{t.cancel}</button>
                <button type="submit" disabled={busy || !/^\d{6}$/.test(code.trim())} className={PRIMARY}>{t.confirm}</button>
              </div>
            </form>
          </Modal>,
          document.body,
        )}
    </div>
  );
}
