import { Activity, ClipboardList, Clock, FileText, Pill, Stethoscope } from 'lucide-react';
import { useState } from 'react';
import { T } from '../lib/i18n';
import type { Language, TimelineEvent } from '../types';

const CAT_ICON: Record<TimelineEvent['category'], typeof Clock> = {
  symptom: Stethoscope,
  report: FileText,
  medicine: Pill,
  vital: Activity,
  diet: Clock,
  doctor_visit: ClipboardList,
};

export function TimelineView({
  language,
  events,
}: {
  language: Language;
  events: TimelineEvent[];
}) {
  const t = T[language];
  const [filter, setFilter] = useState<'all' | TimelineEvent['category']>('all');

  const filtered = filter === 'all' ? events : events.filter((e) => e.category === filter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{t.timeline.title}</h1>
        <p className="mt-1 text-sm text-[#4b6353] max-w-2xl">{t.timeline.subtitle}</p>
      </div>

      <div className="flex flex-wrap gap-1 p-1 bg-[#e8f2ec] rounded-xl w-fit">
        {(['all', 'symptom', 'vital', 'report', 'medicine', 'doctor_visit'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer ${
              filter === cat ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353] hover:text-[#112217]'
            }`}
          >
            {cat.replace('_', ' ')}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#dce6df] p-8 text-center text-sm text-[#4b6353]">
          {t.timeline.empty}
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#dce6df] divide-y divide-[#dce6df]">
          {filtered.map((ev) => {
            const Icon = CAT_ICON[ev.category] || Clock;
            return (
              <div key={ev.id} className="p-5 flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-[#f0fdf4] text-[#15803d] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-semibold text-[#112217]">{ev.title}</h2>
                    <span className="text-xs text-[#4b6353] tabular-nums shrink-0">
                      {new Date(ev.date).toLocaleDateString()} · {new Date(ev.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[#4b6353]">{ev.detail}</p>
                  <p className="mt-1 text-xs text-[#4b6353]/80">
                    Category: {ev.category.replace('_', ' ')} · Source: {ev.source}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
