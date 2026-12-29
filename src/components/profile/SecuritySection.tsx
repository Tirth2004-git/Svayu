import { KeyRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { renderSVG } from 'uqr';
import { apiFetch, setAuthToken } from '../../lib/api';
import type { ProfileText } from '../../lib/profileI18n';
import type { Language } from '../../types';
import { when } from './PrivacySection';
import { Card, CodeField, DANGER, DANGER_QUIET, messageOf, Modal, type Notify, PasswordField, PRIMARY, SECONDARY } from './ui';

interface Session {
  id: string;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}
type Step = 'password' | 'end-all' | '2fa-start' | '2fa-scan' | '2fa-codes' | '2fa-stop';

const post = <T,>(path: string, body: object = {}) => apiFetch<T>(`/api/account${path}`, { method: 'POST', body: JSON.stringify(body) });

export function SecuritySection({ language, t, notify, onSignOut }: { language: Language; t: ProfileText; notify: Notify; onSignOut: (message?: string) => void }) {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [factor, setFactor] = useState<{ enabled: boolean; recoveryCodesLeft: number } | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [password, setPassword] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [recovery, setRecovery] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, f] = await Promise.all([
        apiFetch<{ sessions: Session[] }>('/api/account/sessions'),
        apiFetch<{ enabled: boolean; recoveryCodesLeft: number }>('/api/account/two-factor'),
      ]);
      setSessions(s.sessions);
      setFactor(f);
    } catch (err) {
      notify(messageOf(err, t.failed), 'error');
    }
  }, [notify, t]);
  useEffect(() => {
    load();
  }, [load]);

  const open = (to: Step | null) => {
    for (const clear of [setPassword, setNext, setRepeat, setCode, setProblem]) clear('');
    setStep(to);
    if (!to) {
      setSetup(null); // The key and codes are not kept once the dialog is closed
      setRecovery([]);
    }
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem('');
    try {
      await action();
    } catch (err) {
      setProblem(messageOf(err, t.failed));
    } finally {
      setBusy(false);
    }
  };

  const actions: Record<Step, () => Promise<void>> = {
    password: async () => {
      if (next.length < 10) return setProblem(t.passwordShort);
      if (next !== repeat) return setProblem(t.passwordDiffers);
      const { token } = await post<{ token: string }>('/password', { currentPassword: password, newPassword: next, code: code || undefined });
      setAuthToken(token);
      open(null);
      notify(t.passwordDone);
      await load();
    },
    'end-all': async () => {
      await post('/sessions/end-all');
      onSignOut(t.signedOutAll);
    },
    '2fa-start': async () => {
      setSetup(await post('/two-factor/start', { password }));
      setPassword('');
      setStep('2fa-scan');
    },
    '2fa-scan': async () => {
      const { recoveryCodes } = await post<{ recoveryCodes: string[] }>('/two-factor/confirm', { code: code.trim() });
      setRecovery(recoveryCodes);
      setStep('2fa-codes');
      await load();
    },
    '2fa-codes': async () => {
      open(null);
      notify(t.twoFactorDone);
    },
    '2fa-stop': async () => {
      await post('/two-factor/disable', { password, code });
      open(null);
      notify(t.twoFactorStopped);
      await load();
    },
  };
  const titles: Record<Step, string> = {
    password: t.changePassword, 'end-all': t.signOutAll, '2fa-start': t.twoFactor, '2fa-scan': t.twoFactor, '2fa-codes': t.recovery, '2fa-stop': t.twoFactor,
  };
  const buttons: Record<Step, string> = {
    password: t.changePassword, 'end-all': t.signOutAll, '2fa-start': t.next, '2fa-scan': t.turnOn, '2fa-codes': t.recoverySaved, '2fa-stop': t.turnOff,
  };

  const endOne = async (id: string) => {
    try {
      await apiFetch(`/api/account/sessions/${id}`, { method: 'DELETE' });
      notify(t.signedOutDevice);
    } catch (err) {
      notify(messageOf(err, t.failed), 'error');
    }
    await load();
  };

  const row = 'flex flex-wrap items-center justify-between gap-3 py-3';
  return (
    <Card id="security" icon={<KeyRound className="w-5 h-5" />} title={t.security}>
      <div className="divide-y divide-[#dce6df]">
        <div className={row}>
          <p className="text-sm font-semibold">{t.password}</p>
          <button type="button" onClick={() => open('password')} className={SECONDARY}>{t.changePassword}</button>
        </div>
        <div className={row}>
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-sm font-semibold">{t.twoFactor}</p>
            <p className="text-sm text-[#4b6353]">{!factor ? t.loading : factor.enabled ? t.twoFactorOn(factor.recoveryCodesLeft) : t.twoFactorOff}</p>
          </div>
          {factor && (
            <button type="button" onClick={() => open(factor.enabled ? '2fa-stop' : '2fa-start')} className={SECONDARY}>{factor.enabled ? t.turnOff : t.turnOn}</button>
          )}
        </div>
        <div className="py-3 space-y-2">
          <p className="text-sm font-semibold">{t.sessions}</p>
          {!sessions && <p className="text-sm text-[#4b6353]">{t.loading}</p>}
          <ul className="space-y-2">
            {sessions?.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce6df] px-4 py-2.5 text-sm">
                <span>
                  {s.device}
                  {s.current && <span className="ml-2 rounded-full bg-[#dcfce7] px-2 py-0.5 text-xs text-[#14532d]">{t.thisDevice}</span>}
                  <span className="block text-xs text-[#4b6353]">{t.lastSeen}: {when(s.lastSeenAt, language)}</span>
                </span>
                {!s.current && <button type="button" onClick={() => endOne(s.id)} aria-label={`${t.signOut}: ${s.device}`} className={SECONDARY}>{t.signOut}</button>}
              </li>
            ))}
          </ul>
        </div>
        <div className="pt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => onSignOut()} className={SECONDARY}>{t.signOut}</button>
          <button type="button" onClick={() => open('end-all')} className={DANGER_QUIET}>{t.signOutAll}</button>
        </div>
      </div>

      {step && (
        <Modal title={titles[step]} onClose={() => open(null)}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(actions[step]);
            }}
          >
            {step === 'password' && (
              <>
                <p className="text-sm text-[#4b6353]">{t.passwordNote}</p>
                <PasswordField label={t.currentPassword} value={password} onChange={setPassword} />
                <PasswordField label={t.newPassword} value={next} onChange={setNext} autoComplete="new-password" />
                <PasswordField label={t.repeatPassword} value={repeat} onChange={setRepeat} autoComplete="new-password" />
              </>
            )}
            {step === 'end-all' && <p className="text-sm">{t.signOutAllText}</p>}
            {(step === '2fa-start' || step === '2fa-stop') && <PasswordField label={t.enterPassword} value={password} onChange={setPassword} />}
            {(step === '2fa-stop' || (step === 'password' && factor?.enabled)) && <CodeField label={t.codeOrRecovery} value={code} onChange={setCode} />}
            {step === '2fa-scan' && setup && (
              <>
                <p className="text-sm">{t.scan}</p>
                <img src={`data:image/svg+xml,${encodeURIComponent(renderSVG(setup.uri))}`} alt="QR" className="mx-auto w-48 h-48" />
                <p className="text-sm">{t.key}: <code className="break-all font-semibold">{setup.secret.match(/.{1,4}/g)!.join(' ')}</code></p>
                <CodeField label={t.code} value={code} onChange={setCode} />
              </>
            )}
            {step === '2fa-codes' && (
              <>
                <p className="text-sm">{t.recoveryText}</p>
                <ul className="grid grid-cols-2 gap-2 rounded-xl bg-[#f6faf7] p-4 font-mono text-sm">{recovery.map((c) => <li key={c}>{c}</li>)}</ul>
              </>
            )}
            {problem && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">{problem}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {step !== '2fa-codes' && <button type="button" onClick={() => open(null)} className={SECONDARY}>{t.cancel}</button>}
              <button type="submit" disabled={busy} className={step === 'end-all' || step === '2fa-stop' ? DANGER : PRIMARY}>{buttons[step]}</button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  );
}
