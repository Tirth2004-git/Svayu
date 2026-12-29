import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { ProfileText } from '../../lib/profileI18n';
import type { Language, PatientProfile } from '../../types';
import { Card, messageOf, type Notify, SECONDARY } from './ui';

const SWITCHES = ['doctorAccessConsent', 'shareSummariesConsent', 'shareReportsConsent', 'shareVitalsConsent', 'shareMedicinesConsent'] as const;
type Switch = (typeof SWITCHES)[number];

interface HistoryEntry {
  id: string;
  timestamp: string;
  actorName: string;
  action: string;
  detail: string;
}

export const when = (iso: string, language: Language) =>
  iso ? new Date(iso).toLocaleString(`${language}-IN`, { dateStyle: 'medium', timeStyle: 'short' }) : '';

export function PrivacySection({ profile, language, t, notify, onRefresh }: { profile: PatientProfile; language: Language; t: ProfileText; notify: Notify; onRefresh: () => Promise<void> | void }) {
  const [busy, setBusy] = useState<Switch | null>(null);
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);

  useEffect(() => {
    if (!open) return;
    apiFetch<{ history: HistoryEntry[] }>('/api/patient/privacy-history').then(
      (res) => setHistory(res.history),
      (err) => notify(messageOf(err, t.failed), 'error'),
    );
  }, [open, profile, notify, t]);

  const change = async (key: Switch) => {
    setBusy(key);
    try {
      await apiFetch('/api/patient/profile', { method: 'PUT', body: JSON.stringify({ [key]: !profile[key] }) });
      await onRefresh();
      notify(t.consentSaved);
    } catch (err) {
      notify(messageOf(err, t.failed), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card id="privacy" icon={<ShieldCheck className="w-5 h-5" />} title={t.privacy} intro={t.privacyIntro}>
      <ul className="divide-y divide-[#dce6df]">
        {SWITCHES.map((key) => {
          const on = Boolean(profile[key]);
          const changedAt = profile.consentChangedAt?.[key];
          return (
            <li key={key} className="py-3.5 flex items-start justify-between gap-4">
              <div id={`consent-${key}`}>
                <p className="text-sm font-semibold text-[#112217]">{t[key]}</p>
                <p className="mt-0.5 text-sm text-[#4b6353]">{t[`${key}Text`]}</p>
                {on && key !== 'doctorAccessConsent' && !profile.doctorAccessConsent && <p className="mt-0.5 text-xs text-amber-800">{t.needsView}</p>}
                {changedAt && <p className="mt-0.5 text-xs text-[#4b6353]">{t.since}: {when(changedAt, language)}</p>}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-labelledby={`consent-${key}`}
                disabled={busy !== null}
                onClick={() => change(key)}
                className="shrink-0 inline-flex items-center gap-2 min-h-[44px] text-xs font-medium text-[#4b6353] cursor-pointer disabled:opacity-50"
              >
                {on ? t.on : t.off}
                <span className={`relative w-11 h-6 rounded-full transition-colors ${on ? 'bg-[#15803d]' : 'bg-[#9db0a3]'}`}>
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={SECONDARY}>{open ? t.historyHide : t.historyShow}</button>
      {open && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#0e3a20]">{t.history}</h3>
          {history === null && <p className="text-sm text-[#4b6353]">{t.loading}</p>}
          {history?.length === 0 && <p className="text-sm text-[#4b6353]">{t.historyEmpty}</p>}
          <ul className="max-h-72 overflow-y-auto divide-y divide-[#dce6df] text-sm">
            {history?.map((h) => (
              <li key={h.id} className="py-2 flex flex-wrap justify-between gap-x-4">
                <span>
                  {t.events[h.action] ?? h.action}: <span className="text-[#4b6353]">{h.action.startsWith('DOCTOR_READ') || h.action === 'DOCTOR_FILE_OPEN' ? h.actorName : h.detail}</span>
                </span>
                <time dateTime={h.timestamp} className="text-xs text-[#4b6353]">{when(h.timestamp, language)}</time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
