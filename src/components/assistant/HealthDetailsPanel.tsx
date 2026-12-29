import { AlertTriangle, ChevronDown, Pencil, Sparkles, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { AI_TEXT } from '../../lib/aiText';
import { T } from '../../lib/i18n';
import type { DashboardPayload, Language, SymptomRecord } from '../../types';
import { BodyDiagram } from '../BodyDiagram';
import { areaLabel, DURATIONS, hasDetails, type HealthDetails, severityOf, SYMPTOMS } from './details';
import { TEXT } from './text';

const LOCALE: Record<Language, string> = { en: 'en-IN', gu: 'gu-IN', hi: 'hi-IN' };
const INPUT =
  'w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-white px-3.5 text-base sm:text-sm focus:outline-none focus:border-[#15803d] focus:ring-2 focus:ring-[#15803d]/15';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2.5 min-w-0">
      <legend className="text-sm font-semibold text-[#0e3a20]">{title}</legend>
      {children}
    </fieldset>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-[40px] px-3.5 rounded-full border text-sm font-medium transition-colors cursor-pointer ${
        active ? 'bg-[#15803d] border-[#15803d] text-white' : 'bg-white border-[#dce6df] text-[#112217] hover:bg-[#f0fdf4]'
      }`}
    >
      {children}
    </button>
  );
}

function Consultation({ record, language }: { record: SymptomRecord; language: Language }) {
  const text = TEXT[language];
  const facts = [record.bodyLocation && areaLabel(record.bodyLocation, language), record.duration].filter(Boolean).join(' · ');
  return (
    <details className="group rounded-2xl border border-[#dce6df] bg-white">
      <summary className="flex items-start justify-between gap-2 p-3.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-xs text-[#4b6353] tabular-nums">
            {new Date(record.createdAt).toLocaleString(LOCALE[language], { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
          <span className="block mt-0.5 text-sm font-medium text-[#112217] line-clamp-2 break-words">{record.symptoms}</span>
          {facts && <span className="block mt-0.5 text-xs text-[#4b6353]">{facts}</span>}
          {record.isEmergency && (
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
              <AlertTriangle className="w-3 h-3" /> {text.emergency}
            </span>
          )}
        </span>
        <ChevronDown className="w-4 h-4 mt-0.5 shrink-0 text-[#4b6353] transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-[#dce6df] p-3.5 space-y-2 text-sm text-[#112217]">
        <p className="whitespace-pre-wrap break-words leading-relaxed">{record.aiSummary}</p>
        {!record.isEmergency && record.possibleConditions.length > 0 && (
          <p>
            <span className="text-[#4b6353]">{text.discussed}:</span> {record.possibleConditions.join(' · ')}
          </p>
        )}
        {record.recommendedSpecialist && (
          <p>
            <span className="text-[#4b6353]">{text.specialist}:</span> {record.recommendedSpecialist}
          </p>
        )}
      </div>
    </details>
  );
}

/** Everything here is optional, and nothing is sent until the patient asks for it. */
export function HealthDetailsPanel({
  language,
  details,
  data,
  busy,
  onChange,
  onClear,
  onAsk,
  onClose,
  onEditProfile,
}: {
  language: Language;
  details: HealthDetails;
  data: Pick<DashboardPayload, 'profile' | 'symptomHistory' | 'medicines'>;
  busy: boolean;
  onChange: (change: Partial<HealthDetails>) => void;
  onClear: () => void;
  onAsk: () => void;
  onClose: () => void;
  onEditProfile: () => void;
}) {
  const text = TEXT[language];
  const [tab, setTab] = useState<'symptoms' | 'details' | 'history'>('symptoms');
  const { profile } = data;
  const history = data.symptomHistory ?? [];
  const level = severityOf(details.score);
  const levelText = level && { mild: T[language].assistant.severityMild, moderate: T[language].assistant.severityModerate, severe: T[language].assistant.severitySevere }[level];
  const chosen = hasDetails(details);
  const saved: Array<[string, string[]]> = [
    [text.conditions, profile.existingConditions ?? []],
    [text.allergies, profile.allergies ?? []],
    [text.medicines, (data.medicines ?? []).filter((m) => m.active).map((m) => `${m.name} ${m.strength}`.trim())],
  ];

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-t-3xl sm:rounded-none xl:rounded-3xl border border-[#dce6df] bg-white xl:shadow-[0_1px_3px_rgba(14,58,32,0.06)]">
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div>
          <h2 className="text-base font-bold text-[#0e3a20]">
            {text.panelTitle} <span className="text-sm font-medium text-[#4b6353]">{text.optionalTag}</span>
          </h2>
          <p className="mt-0.5 text-xs text-[#4b6353]">{text.panelHint}</p>
        </div>
        <button
          type="button"
          id="close-health-details"
          onClick={onClose}
          aria-label={text.close}
          className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#4b6353] hover:bg-[#f0fdf4] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="mx-5 mt-3 grid grid-cols-3 gap-1 rounded-xl border border-[#dce6df] bg-[#f0fdf4] p-1">
        {(['symptoms', 'details', 'history'] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              tab === id ? 'bg-white text-[#15803d] shadow-sm' : 'text-[#4b6353] hover:text-[#112217]'
            }`}
          >
            {text.tabs[id]}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-6">
        {tab === 'symptoms' && (
          <>
            <Block title={text.where}>
              <BodyDiagram selected={details.area} onSelect={(area) => onChange({ area })} language={language} />
            </Block>
            <Block title={text.which}>
              <div className="flex flex-wrap gap-2">
                {SYMPTOMS.map((s) => {
                  const active = details.symptoms.includes(s.id);
                  return (
                    <Chip
                      key={s.id}
                      active={active}
                      onClick={() =>
                        onChange({ symptoms: active ? details.symptoms.filter((id) => id !== s.id) : [...details.symptoms, s.id] })
                      }
                    >
                      {s.labels[language]}
                    </Chip>
                  );
                })}
              </div>
            </Block>
            <Block title={text.since}>
              <div className="flex flex-wrap gap-2">
                {DURATIONS.map((d) => (
                  <Chip
                    key={d.id}
                    active={details.duration === d.id}
                    onClick={() => onChange({ duration: details.duration === d.id ? '' : d.id })}
                  >
                    {d.labels[language]}
                  </Chip>
                ))}
              </div>
            </Block>
            <Block title={text.severity}>
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
                  const active = n === details.score;
                  const color = { mild: 'bg-[#15803d] border-[#15803d]', moderate: 'bg-amber-600 border-amber-600', severe: 'bg-red-600 border-red-600' }[severityOf(n)!];
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange({ score: active ? 0 : n })}
                      className={`h-11 rounded-xl border text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                        active ? `${color} text-white` : 'border-[#dce6df] bg-white text-[#112217] hover:bg-[#f0fdf4]'
                      }`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              {levelText && (
                <p className="text-sm text-[#4b6353]">
                  {details.score}/10 · {levelText}
                </p>
              )}
            </Block>
          </>
        )}

        {tab === 'details' && (
          <>
            <div className="space-y-4">
              <div>
                <label htmlFor="details-other" className="mb-1.5 block text-sm font-medium text-[#0e3a20]">{text.other}</label>
                <input id="details-other" type="text" maxLength={180} value={details.other} onChange={(e) => onChange({ other: e.target.value })} className={INPUT} />
              </div>
              <div>
                <label htmlFor="details-age" className="mb-1.5 block text-sm font-medium text-[#0e3a20]">{AI_TEXT[language].age}</label>
                <input
                  id="details-age"
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={details.age ?? (profile.age > 0 ? String(profile.age) : '')}
                  onChange={(e) => onChange({ age: e.target.value.replace(/\D/g, '') })}
                  className={INPUT}
                />
                {details.age === null && profile.age > 0 && <p className="mt-1 text-xs text-[#4b6353]">{text.fromProfile}</p>}
              </div>
              <div>
                <label htmlFor="details-risks" className="mb-1.5 block text-sm font-medium text-[#0e3a20]">{AI_TEXT[language].riskFactors}</label>
                <input id="details-risks" type="text" maxLength={500} value={details.risks} onChange={(e) => onChange({ risks: e.target.value })} className={INPUT} />
              </div>
            </div>
            <section className="rounded-2xl border border-[#dce6df] bg-[#f6faf7] p-4 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0e3a20]">{text.fromProfile}</h3>
                <p className="mt-0.5 text-xs text-[#4b6353]">{text.profileUse}</p>
              </div>
              <dl className="space-y-2 text-sm">
                {saved.map(([title, items]) => (
                  <div key={title}>
                    <dt className="text-xs text-[#4b6353]">{title}</dt>
                    <dd className={items.length ? 'font-medium text-[#112217] break-words' : 'text-[#4b6353]'}>
                      {items.join(', ') || text.notEntered}
                    </dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                onClick={onEditProfile}
                className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803d] hover:underline cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" /> {text.editProfile}
              </button>
            </section>
          </>
        )}

        {tab === 'history' &&
          (history.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#dce6df] p-5 text-center text-sm text-[#4b6353]">{text.noHistory}</p>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-[#4b6353]">{text.historyNote}</p>
              {history.map((record) => (
                <Consultation key={record.id} record={record} language={language} />
              ))}
            </div>
          ))}
      </div>

      {tab !== 'history' && (
        <div className="border-t border-[#dce6df] px-5 py-3.5">
          <div className="flex gap-2">
            {chosen && (
              <button
                type="button"
                onClick={onClear}
                className="min-h-[48px] rounded-xl border border-[#dce6df] px-4 text-sm font-medium text-[#4b6353] hover:bg-[#f6faf7] cursor-pointer"
              >
                {text.clear}
              </button>
            )}
            <button
              type="button"
              disabled={!chosen || busy}
              onClick={onAsk}
              className="min-h-[48px] flex-1 rounded-xl bg-[#15803d] px-4 text-sm font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors hover:bg-[#166534] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" /> {text.ask}
            </button>
          </div>
          {!chosen && <p className="mt-2 text-xs text-[#4b6353]">{text.askHint}</p>}
        </div>
      )}
    </div>
  );
}
