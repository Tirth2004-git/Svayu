import { Database, Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ApiError, apiFetch, clearDeviceData, fetchFile } from '../../lib/api';
import type { ProfileText } from '../../lib/profileI18n';
import { Card, CodeField, DANGER, DANGER_QUIET, Field, INPUT, messageOf, Modal, type Notify, PasswordField, PRIMARY, SECONDARY } from './ui';

export function DataSection({ t, notify, onSignOut }: { t: ProfileText; notify: Notify; onSignOut: (message?: string) => void }) {
  const [busy, setBusy] = useState('');
  const [step, setStep] = useState(0); // 0 while the dialog is closed
  const [understood, setUnderstood] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeNeeded, setCodeNeeded] = useState(false);
  const [word, setWord] = useState('');
  const [problem, setProblem] = useState('');

  const download = async (what: string, name: string) => {
    setBusy(what);
    try {
      const url = URL.createObjectURL(await fetchFile(`/api/account/export/${what}`));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      notify(t.downloaded);
    } catch (err) {
      notify(messageOf(err, t.failed), 'error');
    } finally {
      setBusy('');
    }
  };

  const close = () => {
    setStep(0);
    setUnderstood(false);
    setCodeNeeded(false);
    for (const clear of [setPassword, setCode, setWord, setProblem]) clear('');
  };
  const erase = async () => {
    setBusy('erase');
    setProblem('');
    try {
      await apiFetch('/api/patient/data', { method: 'DELETE', body: JSON.stringify({ password, code: code || undefined, confirm: word }) });
      clearDeviceData();
      onSignOut(t.eraseDone);
    } catch (err) {
      setProblem(messageOf(err, t.failed));
      if (err instanceof ApiError && err.status === 403) {
        setStep(2); // Something about the password or code was wrong
        setCodeNeeded(codeNeeded || Boolean(err.details.codeNeeded));
      }
    } finally {
      setBusy('');
    }
  };

  const ready = step === 1 ? understood : step === 2 ? password !== '' && (!codeNeeded || code !== '') : word === 'DELETE';
  return (
    <Card id="data" icon={<Database className="w-5 h-5" />} title={t.data} intro={t.downloadNote}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {([
          ['all', 'svayu-health-data.json', t.downloadAll, t.downloadAllText],
          ['reports', 'svayu-reports.csv', t.exportReports, t.csvText],
          ['vitals', 'svayu-vitals.csv', t.exportVitals, t.csvText],
        ] as const).map(([what, name, label, text]) => (
          <button key={what} type="button" disabled={busy !== ''} onClick={() => download(what, name)} className="rounded-xl border border-[#dce6df] bg-[#f6faf7] p-4 text-left hover:bg-[#f0fdf4] disabled:opacity-50 cursor-pointer">
            <Download className="w-5 h-5 text-[#15803d]" />
            <span className="mt-2 block text-sm font-semibold">{label}</span>
            <span className="block text-xs text-[#4b6353]">{busy === what ? t.loading : text}</span>
          </button>
        ))}
      </div>
      <div className="pt-4 border-t border-[#dce6df] space-y-3">
        <p className="text-sm text-[#4b6353]">{t.eraseText}</p>
        <button type="button" onClick={() => setStep(1)} className={`${DANGER_QUIET} inline-flex items-center gap-2 text-left`}>
          <Trash2 className="w-4 h-4 shrink-0" /> {t.erase}
        </button>
      </div>

      {step > 0 && (
        <Modal title={t.eraseTitle} onClose={close}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!ready) return;
              if (step < 3) {
                setProblem('');
                setStep(step + 1);
              } else erase();
            }}
          >
            <p className="text-xs font-medium text-[#4b6353]">{t.stepOf(step)}</p>
            {step === 1 && (
              <>
                <p className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800">{t.eraseText}</p>
                <p className="text-sm">{t.eraseKept}</p>
                <p className="text-sm">{t.eraseTip}</p>
                <label className="flex items-start gap-3 text-sm cursor-pointer">
                  <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-red-600" />
                  {t.eraseUnderstand}
                </label>
              </>
            )}
            {step === 2 && (
              <>
                <PasswordField label={t.erasePassword} value={password} onChange={setPassword} />
                {codeNeeded && <CodeField label={t.codeOrRecovery} value={code} onChange={setCode} />}
              </>
            )}
            {step === 3 && (
              <Field label={t.eraseLast}>
                {(p) => <input {...p} autoComplete="off" autoCapitalize="characters" value={word} onChange={(e) => setWord(e.target.value)} className={INPUT} />}
              </Field>
            )}
            {problem && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">{problem}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={close} className={SECONDARY}>{t.cancel}</button>
              <button type="submit" disabled={!ready || busy !== ''} className={step === 3 ? DANGER : PRIMARY}>{step === 3 ? t.eraseButton : t.next}</button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  );
}
