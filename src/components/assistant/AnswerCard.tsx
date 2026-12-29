import {
  AlertTriangle,
  Building2,
  Check,
  ChevronDown,
  FileText,
  HeartPulse,
  Info,
  Lightbulb,
  ListChecks,
  Loader2,
  type LucideIcon,
  MessageCircleQuestion,
  Pill,
  Save,
  ThumbsDown,
  ThumbsUp,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { AI_TEXT } from '../../lib/aiText';
import { apiFetch } from '../../lib/api';
import { T } from '../../lib/i18n';
import type { AssistantResponse, Language, MedicalReport, NavSection } from '../../types';
import { EmergencyBanner } from '../EmergencyBanner';
import { SourceList } from '../SourceList';
import type { ChatItem } from './conversation';
import { FoodSuggestions } from './FoodSuggestions';
import { MedicineSuggestions } from './MedicineSuggestions';
import { SPEAK_UI } from './spokenAnswer';
import { TEXT } from './text';

interface Shared {
  language: Language;
  timezone: string;
  onNavigate: (section: NavSection, hint?: string) => void;
  onSaved: (message: string) => void;
}

function List({ items, className = '' }: { items: string[]; className?: string }) {
  return (
    <ul className={`space-y-1.5 text-sm leading-relaxed ${className}`}>
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5">
          <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
          <span className="min-w-0 break-words">{item}</span>
        </li>
      ))}
    </ul>
  );
}

function Section({ icon: Icon, title, tone = 'plain', children }: { icon: LucideIcon; title: string; tone?: 'plain' | 'soft' | 'warning'; children: ReactNode }) {
  const box = { plain: 'border-[#dce6df] bg-white', soft: 'border-[#cfe8d7] bg-[#f0fdf4]', warning: 'border-red-200 bg-red-50' }[tone];
  return (
    <section className={`rounded-2xl border p-4 ${box}`}>
      <h3 className={`mb-2.5 flex items-center gap-2 text-sm font-semibold ${tone === 'warning' ? 'text-red-800' : 'text-[#0e3a20]'}`}>
        <Icon className={`h-4 w-4 shrink-0 ${tone === 'warning' ? 'text-red-600' : 'text-[#15803d]'}`} />
        {title}
      </h3>
      {children}
    </section>
  );
}

function Fold({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-[#dce6df] bg-white">
      <summary className="flex min-h-[48px] items-center gap-2 px-4 py-2 text-sm font-semibold text-[#0e3a20] cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <Icon className="h-4 w-4 shrink-0 text-[#15803d]" />
        <span className="flex-1">{title}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[#4b6353] transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-[#dce6df] p-4">{children}</div>
    </details>
  );
}

function Analysis({ answer, language, timezone, onNavigate, onSaved }: { answer: AssistantResponse } & Shared) {
  const text = TEXT[language];
  const ai = AI_TEXT[language];
  const guidance = [...answer.nextSteps, ...answer.homeCare.doList, answer.homeCare.hydrationAndRest].filter(Boolean);
  const warnings = [...answer.warningSigns, answer.homeCare.whenNotEnough].filter(Boolean);
  const urgent = ['now', 'today'].includes(answer.consultation.when);
  const extra = (
    [
      [ai.risks, answer.riskIndicators],
      [ai.missing, answer.missingInformation],
      [ai.tests, answer.recommendedTests],
      [ai.evidence, [answer.treatmentSystems.evidenceSupported]],
      [ai.traditional, [answer.treatmentSystems.traditionalLimitedEvidence]],
    ] as Array<[string, string[]]>
  )
    .map(([title, items]) => [title, items.filter(Boolean)] as const)
    .filter(([, items]) => items.length > 0);

  return (
    <div className="space-y-3">
      <section className={`rounded-2xl border p-4 ${urgent ? 'border-red-200 bg-red-50' : 'border-[#cfe8d7] bg-[#f0fdf4]'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-52">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0e3a20]">
              <HeartPulse className={`h-4 w-4 shrink-0 ${urgent ? 'text-red-600' : 'text-[#15803d]'}`} />
              <span>
                {ai.doctorVisit}: {ai.when[answer.consultation.when]}
              </span>
            </h3>
            {answer.consultation.reason && <p className="mt-1.5 text-sm leading-relaxed">{answer.consultation.reason}</p>}
            {answer.recommendedSpecialist && (
              <p className="mt-1 text-sm">
                <span className="text-[#4b6353]">{ai.specialist}</span> <strong>{answer.recommendedSpecialist}</strong>
              </p>
            )}
          </div>
          {answer.recommendedSpecialist && (
            <button
              type="button"
              onClick={() => onNavigate('hospitals', answer.recommendedSpecialist)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#15803d] px-4 text-sm font-semibold text-white hover:bg-[#166534] cursor-pointer"
            >
              <Building2 className="h-4 w-4 shrink-0" /> {ai.findHospitals}
            </button>
          )}
        </div>
      </section>

      {answer.possibleConditions.length > 0 && (
        <Section icon={Lightbulb} title={text.explanations}>
          <p className="-mt-1.5 mb-2 text-xs text-[#4b6353]">{T[language].assistant.notDiagnosis}</p>
          <ul className="divide-y divide-[#dce6df]">
            {answer.possibleConditions.map((c, i) => (
              <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <p className="text-sm font-semibold">{c.name}</p>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      c.urgency === 'urgent' ? 'bg-red-50 text-red-700' : c.urgency === 'soon' ? 'bg-amber-50 text-amber-800' : 'bg-[#f0fdf4] text-[#15803d]'
                    }`}
                  >
                    {ai.urgency[c.urgency] ?? ai.urgency.soon}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-[#4b6353]">{c.why}</p>
                {c.supportingSymptoms?.length > 0 && (
                  <p className="mt-1 text-xs">
                    {ai.supporting}: {c.supportingSymptoms.join(' · ')}
                  </p>
                )}
                {c.libraryId && (
                  <button
                    type="button"
                    onClick={() => onNavigate('library', c.libraryId)}
                    className="min-h-[32px] text-xs font-semibold text-[#15803d] underline cursor-pointer"
                  >
                    {ai.readMore}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(guidance.length > 0 || answer.homeCare.avoidList.length > 0) && (
        <Section icon={ListChecks} title={text.guidance}>
          <List items={guidance} />
          {answer.homeCare.avoidList.length > 0 && (
            <>
              <h4 className="mb-1.5 mt-3 text-xs font-semibold text-[#4b6353]">{text.avoid}</h4>
              <List items={answer.homeCare.avoidList} />
            </>
          )}
        </Section>
      )}

      <Section icon={AlertTriangle} title={text.warnings} tone="warning">
        {warnings.length > 0 && <List items={warnings} className="mb-2 text-red-900" />}
        <p className="text-sm leading-relaxed text-red-900">{text.noWarnings}</p>
      </Section>

      {answer.suggestedMedicines.length > 0 && (
        <Fold icon={Pill} title={ai.medicines}>
          <MedicineSuggestions
            medicines={answer.suggestedMedicines}
            language={language}
            timezone={timezone}
            onOpenReminders={() => onNavigate('reminders')}
            onSaved={onSaved}
          />
        </Fold>
      )}
      {answer.suggestedNutrition.meals.length > 0 && (
        <Fold icon={Utensils} title={ai.food}>
          <FoodSuggestions nutrition={answer.suggestedNutrition} language={language} onSaved={onSaved} />
        </Fold>
      )}
      <Fold icon={Info} title={text.more}>
        <div className="space-y-4">
          {extra.map(([title, items]) => (
            <div key={title}>
              <h4 className="mb-1.5 text-xs font-semibold text-[#15803d]">{title}</h4>
              <List items={items} />
            </div>
          ))}
          <SourceList sources={answer.sources ?? []} language={language} />
        </div>
      </Fold>

      <div className="space-y-1 text-xs leading-relaxed text-[#4b6353]">
        {answer.uncertainty && (
          <p>
            <strong>{ai.uncertainty}</strong> {answer.uncertainty}
          </p>
        )}
        <p>{answer.disclaimer}</p>
      </div>
    </div>
  );
}

function ReportCard({ report, language, onNavigate }: { report: MedicalReport } & Pick<Shared, 'language' | 'onNavigate'>) {
  const text = TEXT[language];
  const ai = AI_TEXT[language].report;
  const color = (status: string) =>
    status === 'normal' ? 'bg-[#f0fdf4] text-[#15803d]' : status === 'unknown' ? 'bg-[#f6faf7] text-[#4b6353]' : 'bg-amber-50 text-amber-800';
  return (
    <div className="space-y-3">
      <Section icon={FileText} title={`${text.reportRead}: ${report.title}`}>
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{report.aiExplanation}</p>
        {report.extractedFacts.length > 0 && (
          <ul className="mt-3 divide-y divide-[#dce6df] rounded-xl border border-[#dce6df]">
            {report.extractedFacts.map((f, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="font-medium">{f.testName}</span>
                <span className="inline-flex items-center gap-2 tabular-nums">
                  {f.result} {f.unit}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${color(f.status)}`}>{ai.status[f.status]}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs leading-relaxed text-[#4b6353]">
          {text.checkValues} {ai.oneValue}
        </p>
      </Section>
      {report.doctorQuestions.length > 0 && (
        <Section icon={MessageCircleQuestion} title={ai.questions} tone="soft">
          <List items={report.doctorQuestions} />
        </Section>
      )}
      <button
        type="button"
        onClick={() => onNavigate('reports')}
        className="min-h-[40px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803d] hover:underline cursor-pointer"
      >
        <FileText className="h-4 w-4" /> {text.openReports}
      </button>
    </div>
  );
}

const ACTION =
  'min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer';
const QUIET = 'border-[#dce6df] bg-white text-[#4b6353] hover:bg-[#f0fdf4] hover:text-[#15803d]';
const CHOSEN = 'border-[#15803d] bg-[#dcfce7] text-[#166534]';

/** One reply, with everything that can be done with it. */
export function AnswerCard({
  item,
  audio,
  canListen,
  busy,
  latest,
  onListen,
  onAnalyseNow,
  onRefresh,
  onError,
  ...shared
}: {
  item: ChatItem;
  audio: 'off' | 'preparing' | 'playing';
  /** Off while the microphone is on, so that it never hears the AI. */
  canListen: boolean;
  busy: boolean;
  latest: boolean;
  onListen: () => void;
  onAnalyseNow: () => void;
  onRefresh: () => void;
  onError: (message: string) => void;
} & Shared) {
  const { language, onNavigate } = shared;
  const text = TEXT[language];
  const { answer, report } = item;
  const [helpful, setHelpful] = useState<boolean | null>(null);
  const [summary, setSummary] = useState<'no' | 'saving' | 'saved'>('no');
  const recordId = answer?.recordId;

  const rate = async (value: boolean) => {
    const next = helpful === value ? null : value;
    const before = helpful;
    setHelpful(next);
    try {
      await apiFetch(`/api/patient/symptoms/${recordId}/feedback`, { method: 'PUT', body: JSON.stringify({ helpful: next }) });
    } catch (err) {
      setHelpful(before);
      onError(err instanceof Error ? err.message : 'Could not save your answer.');
    }
  };

  const saveSummary = async () => {
    setSummary('saving');
    try {
      await apiFetch('/api/ai/doctor-summary', { method: 'POST', body: JSON.stringify({ language }) });
      setSummary('saved');
      onRefresh();
    } catch (err) {
      setSummary('no');
      onError(err instanceof Error ? err.message : 'Could not prepare the summary.');
    }
  };

  return (
    <div className="space-y-3 text-[#112217]">
      {answer?.stage === 'emergency' && <EmergencyBanner language={language} compact stacked />}
      {!report && <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{item.text}</p>}
      {report && <ReportCard report={report} language={language} onNavigate={onNavigate} />}
      {answer?.stage === 'emergency' && answer.nextSteps.length > 0 && (
        <Section icon={AlertTriangle} title={AI_TEXT[language].nextSteps} tone="warning">
          <List items={answer.nextSteps} className="text-red-900" />
        </Section>
      )}
      {answer?.stage === 'analysis' && <Analysis answer={answer} {...shared} />}
      {answer && answer.followUpQuestions.length > 0 && (
        <Section icon={MessageCircleQuestion} title={text.questions} tone="soft">
          <ol className="space-y-2 text-sm leading-relaxed">
            {answer.followUpQuestions.map((q, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="font-semibold tabular-nums text-[#15803d]">{i + 1}.</span>
                <span className="min-w-0">{q}</span>
              </li>
            ))}
          </ol>
          {latest && answer.stage === 'followup' && (
            <button
              type="button"
              disabled={busy}
              onClick={onAnalyseNow}
              className="mt-3 min-h-[40px] rounded-xl border border-[#15803d]/30 bg-white px-4 text-sm font-semibold text-[#15803d] hover:bg-[#dcfce7] disabled:opacity-50 cursor-pointer"
            >
              {T[language].assistant.getAnalysisNow}
            </button>
          )}
        </Section>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-[#dce6df] pt-3">
        {recordId && (
          <>
            <button type="button" aria-pressed={helpful === true} onClick={() => rate(true)} className={`${ACTION} ${helpful === true ? CHOSEN : QUIET}`}>
              <ThumbsUp className="h-3.5 w-3.5" /> {text.helpful}
            </button>
            <button type="button" aria-pressed={helpful === false} onClick={() => rate(false)} className={`${ACTION} ${helpful === false ? CHOSEN : QUIET}`}>
              <ThumbsDown className="h-3.5 w-3.5" /> {text.notHelpful}
            </button>
          </>
        )}
        <button type="button" disabled={!canListen} onClick={onListen} className={`${ACTION} ${audio === 'playing' ? CHOSEN : QUIET}`}>
          {audio === 'preparing' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> {SPEAK_UI[language].preparing}
            </>
          ) : audio === 'playing' ? (
            <>
              <VolumeX className="h-3.5 w-3.5" /> {SPEAK_UI[language].stop}
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5" /> {text.readAloud}
            </>
          )}
        </button>
        {answer?.stage === 'analysis' &&
          (summary === 'saved' ? (
            <button type="button" onClick={() => onNavigate('summary')} className={`${ACTION} ${CHOSEN}`}>
              <Check className="h-3.5 w-3.5" /> {text.saved} · {text.openSummary}
            </button>
          ) : (
            <button type="button" disabled={summary === 'saving'} title={text.saveHint} onClick={saveSummary} className={`${ACTION} ${QUIET}`}>
              {summary === 'saving' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {summary === 'saving' ? text.saving : text.saveSummary}
            </button>
          ))}
      </div>
    </div>
  );
}
