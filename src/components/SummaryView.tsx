import { CheckCircle2, ClipboardList, Loader2, Printer } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/api';
import { T, STATUS_TEXT } from '../lib/i18n';
import { aboutPerson } from '../lib/person';
import type { DoctorSummaryRecord, Language, PatientProfile } from '../types';

export function SummaryView({
  language,
  profile,
  summaries,
  onRefresh,
}: {
  language: Language;
  profile: PatientProfile;
  summaries: DoctorSummaryRecord[];
  onRefresh: () => void;
}) {
  const t = T[language];
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    try {
      await apiFetch('/api/ai/doctor-summary', {
        method: 'POST',
        body: JSON.stringify({ language }),
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare summary');
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/api/doctor-summary/${id}/approve`, { method: 'PATCH' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve summary');
    }
  };

  const latest = summaries[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{t.summary.title}</h1>
          <p className="mt-1 text-sm text-[#4b6353] max-w-2xl">{t.summary.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardList className="w-4 h-4" />}
            <span>{t.summary.generateBtn}</span>
          </button>
          {latest && (
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#dce6df] bg-white text-sm font-medium text-[#112217] inline-flex items-center gap-2 hover:bg-[#f0fdf4] cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{t.summary.printBtn}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{error}</p>
      )}

      {!latest ? (
        <div className="rounded-2xl bg-white border border-[#dce6df] p-8 text-center text-sm text-[#4b6353]">
          {t.summary.empty}
        </div>
      ) : (
        <article className="rounded-2xl bg-white border border-[#dce6df] p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#dce6df] pb-4">
            <div>
              <h2 className="text-xl font-bold text-[#0e3a20]">
                Svayu Doctor Visit Summary
              </h2>
              <p className="mt-1 text-sm text-[#4b6353]">
                {profile.fullName || 'Patient'} · {aboutPerson(profile)} · Generated{' '}
                {new Date(latest.createdAt).toLocaleDateString()}
              </p>
            </div>
            <div className="no-print">
              {latest.approvedByPatient ? (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803d]">
                  <CheckCircle2 className="w-4 h-4" /> {t.summary.approved}
                  {latest.reviewedAt && ` · ${STATUS_TEXT[language].reviewed}`}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleApprove(latest.id)}
                  className="min-h-[40px] px-4 rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 text-sm font-medium text-[#15803d] cursor-pointer"
                >
                  {t.summary.approveBtn}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-semibold text-[#0e3a20] mb-2">{t.summary.factsTitle}</h3>
              <ul className="list-disc list-inside space-y-1.5 text-sm text-[#112217]">
                {latest.extractedFacts.map((f, i) => <li key={i}>{f}</li>)}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#4b6353] mb-2">{t.summary.observationsTitle}</h3>
              <ul className="list-disc list-inside space-y-1.5 text-sm text-[#4b6353]">
                {latest.aiObservations.map((o, i) => <li key={i}>{o}</li>)}
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-[#dce6df] text-sm">
            <div>
              <h4 className="font-semibold text-[#0e3a20] mb-1.5">Medications</h4>
              <ul className="space-y-1 text-[#112217]">
                {latest.medicationsList.length ? latest.medicationsList.map((m, i) => <li key={i}>• {m}</li>) : <li className="text-[#4b6353]">None listed</li>}
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-[#0e3a20] mb-1.5">Abnormal Labs</h4>
              <ul className="space-y-1 text-[#112217]">
                {latest.abnormalLabs.length ? latest.abnormalLabs.map((l, i) => <li key={i}>• {l}</li>) : <li className="text-[#4b6353]">None flagged</li>}
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-[#0e3a20] mb-1.5">Vitals Snapshot</h4>
              <ul className="space-y-1 text-[#112217]">
                {latest.vitalsSnapshot.length ? latest.vitalsSnapshot.map((v, i) => <li key={i}>• {v}</li>) : <li className="text-[#4b6353]">No vitals logged</li>}
              </ul>
            </div>
          </div>

          <div className="pt-4 border-t border-[#dce6df]">
            <h4 className="text-sm font-semibold text-[#0e3a20] mb-1.5">Questions to Ask Your Doctor</h4>
            <ul className="list-decimal list-inside space-y-1 text-sm text-[#112217]">
              {latest.questionsForDoctor.map((q, i) => <li key={i}>{q}</li>)}
            </ul>
          </div>

          <p className="text-xs text-[#4b6353] pt-2">
            AI does not claim a symptom caused a disease simply because both appear in the timeline. Please review and verify all entries with your clinician.
          </p>
        </article>
      )}
    </div>
  );
}
