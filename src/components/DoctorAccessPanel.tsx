import { Stethoscope } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { ProfileText } from '../lib/profileI18n';
import type { DoctorPermissions, Language, PatientProfile } from '../types';
import { when } from './profile/PrivacySection';
import { Card, DANGER, DANGER_QUIET, Field, INPUT, messageOf, Modal, type Notify, PRIMARY, SECONDARY } from './profile/ui';

interface DoctorEntry {
  id: string;
  name: string;
  email: string;
  specialization: string;
  grantedAt: string;
  status: 'active' | 'paused';
  permissions: DoctorPermissions;
  allowedNow: DoctorPermissions;
}

const KINDS = ['summaries', 'reports', 'vitals', 'medicines'] as const;
const NONE: DoctorPermissions = { summaries: false, reports: false, vitals: false, medicines: false };

/** Lets a patient choose which doctors may open their record, and what each may see. */
export function DoctorAccessPanel({ profile, language, t, notify, onRefresh }: { profile: PatientProfile; language: Language; t: ProfileText; notify: Notify; onRefresh: () => Promise<void> | void }) {
  const [doctors, setDoctors] = useState<DoctorEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [open, setOpen] = useState<{ kind: 'grant' } | { kind: 'view' | 'revoke'; doctor: DoctorEntry } | null>(null);
  const [choice, setChoice] = useState<DoctorPermissions>(NONE);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    try {
      setDoctors((await apiFetch<{ doctors: DoctorEntry[] }>('/api/patient/doctors')).doctors);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    load(); // Also after a switch under "Privacy & consent" changed what counts
  }, [load, profile]);

  const start = (next: NonNullable<typeof open>) => {
    setChoice(next.kind === 'view' ? next.doctor.permissions : NONE);
    setAgreed(false);
    setProblem('');
    setOpen(next);
  };
  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setProblem('');
    try {
      await action();
      setOpen(null);
      await Promise.all([load(), onRefresh()]);
      notify(done);
    } catch (err) {
      setProblem(messageOf(err, t.failed));
    } finally {
      setBusy(false);
    }
  };
  const send = (method: string, path: string, body?: object) => apiFetch(`/api/patient/doctors${path}`, { method, body: body && JSON.stringify(body) });
  const summary = (p: DoctorPermissions) => KINDS.filter((k) => p[k]).map((k) => t[k]).join(', ') || t.basicOnly;

  const choices = (
    <fieldset className="space-y-1">
      <legend className="mb-1 text-sm font-medium">{t.grantWhat}</legend>
      {KINDS.map((k) => (
        <label key={k} className="flex items-center gap-3 min-h-[40px] text-sm cursor-pointer">
          <input type="checkbox" checked={choice[k]} onChange={(e) => setChoice({ ...choice, [k]: e.target.checked })} className="w-5 h-5 accent-[#15803d]" />
          <span>
            {t[k]}
            {open?.kind === 'view' && open.doctor.permissions[k] && !open.doctor.allowedNow[k] && <span className="block text-xs text-amber-800">{t.permBlocked}</span>}
          </span>
        </label>
      ))}
      <p className="text-xs text-[#4b6353]">{t.grantNote}</p>
    </fieldset>
  );
  const problemLine = problem && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">{problem}</p>;
  const cancel = <button type="button" onClick={() => setOpen(null)} className={SECONDARY}>{t.cancel}</button>;

  return (
    <Card id="doctors" icon={<Stethoscope className="w-5 h-5" />} title={t.doctors} intro={t.doctorsIntro}>
      {failed && (
        <p role="alert" className="text-sm text-red-700">
          {t.listFailed} <button type="button" onClick={load} className="underline cursor-pointer">{t.retry}</button>
        </p>
      )}
      {!doctors && !failed && <p className="text-sm text-[#4b6353]">{t.loading}</p>}
      {doctors?.length === 0 && <p className="rounded-xl border border-dashed border-[#dce6df] p-6 text-center text-sm text-[#4b6353]">{t.doctorsEmpty}</p>}
      <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {doctors?.map((d) => (
          <li key={d.id} className="rounded-xl border border-[#dce6df] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold break-words">{d.name}</p>
                <p className="text-xs text-[#4b6353] break-all">{d.email}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${d.status === 'active' ? 'bg-[#dcfce7] text-[#14532d]' : 'bg-amber-100 text-amber-900'}`}>
                <span className="sr-only">{t.status}: </span>{t[d.status]}
              </span>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-[#4b6353]">
              <dt>{t.specialization}</dt><dd className="text-[#112217]">{d.specialization || t.notProvided}</dd>
              <dt>{t.granted}</dt><dd className="text-[#112217]">{when(d.grantedAt, language)}</dd>
              <dt>{t.permissions}</dt><dd className="text-[#112217]">{d.status === 'active' ? summary(d.allowedNow) : t.pausedNote}</dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => start({ kind: 'view', doctor: d })} className={SECONDARY}>{t.view}</button>
              <button type="button" onClick={() => start({ kind: 'revoke', doctor: d })} className={DANGER_QUIET}>{t.revoke}</button>
            </div>
          </li>
        ))}
      </ul>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setEmailError(t.emailBad);
          start({ kind: 'grant' });
        }}
        className="flex flex-wrap items-start gap-2"
      >
        <Field label={t.doctorEmail} error={emailError} className="flex-1 min-w-[220px]">
          {(p) => (
            <input {...p} type="email" value={email} onChange={(e) => {
              setEmail(e.target.value);
              setEmailError('');
            }} className={INPUT} />
          )}
        </Field>
        <button type="submit" className={`${PRIMARY} mt-5`}>{t.grant}</button>
      </form>

      {open?.kind === 'grant' && (
        <Modal title={t.grantTitle} onClose={() => setOpen(null)}>
          <div className="space-y-4">
            <p className="text-sm break-all"><strong>{email.trim()}</strong></p>
            {choices}
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#15803d]" />
              <span className="break-words min-w-0">{t.grantConfirm(email.trim())}</span>
            </label>
            {problemLine}
            <div className="flex justify-end gap-2">
              {cancel}
              <button
                type="button"
                disabled={!agreed || busy}
                onClick={() => run(async () => {
                  await send('POST', '', { email: email.trim(), permissions: choice, switchOnConsents: true });
                  setEmail('');
                }, t.grantDone)}
                className={PRIMARY}
              >
                {t.grant}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {open?.kind === 'view' && (
        <Modal title={t.permTitle(open.doctor.name)} onClose={() => setOpen(null)}>
          <div className="space-y-4">
            {choices}
            {problemLine}
            <div className="flex justify-end gap-2">
              {cancel}
              <button
                type="button"
                disabled={busy}
                onClick={() => run(() => send('PATCH', `/${open.doctor.id}`, { permissions: choice, switchOnConsents: true }), t.permDone)}
                className={PRIMARY}
              >
                {t.permSave}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {open?.kind === 'revoke' && (
        <Modal title={t.revokeTitle} onClose={() => setOpen(null)}>
          <div className="space-y-4">
            <p className="text-sm">{t.revokeText(open.doctor.name)}</p>
            {problemLine}
            <div className="flex justify-end gap-2">
              {cancel}
              <button type="button" disabled={busy} onClick={() => run(() => send('DELETE', `/${open.doctor.id}`), t.revokeDone)} className={DANGER}>{t.revoke}</button>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}
