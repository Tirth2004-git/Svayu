import {
  Activity,
  Bell,
  BookOpen,
  Building2,
  ClipboardList,
  Clock,
  FileText,
  HeartPulse,
  Mic,
  Pill,
  Stethoscope,
  User,
  Users,
  Utensils,
} from 'lucide-react';
import { T } from '../lib/i18n';
import { getNowInTimezone } from '../lib/notifications';
import type { DashboardPayload, Language, NavSection } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

const HERO_IMG = '/src/assets/images/clinexa_hero_care_1798128682754.jpg';

const CARE_TILES: Array<{
  id: Exclude<NavSection, 'home' | 'doctor' | 'admin'>;
  icon: typeof Activity;
  tone: string;
}> = [
  { id: 'assistant', icon: Stethoscope, tone: 'bg-[#dcfce7] text-[#14532d]' },
  { id: 'vitals', icon: HeartPulse, tone: 'bg-[#e6f7ed] text-[#15803d]' },
  { id: 'reports', icon: FileText, tone: 'bg-[#eaf4ee] text-[#166534]' },
  { id: 'library', icon: BookOpen, tone: 'bg-[#e6f7ed] text-[#15803d]' },
  { id: 'medicines', icon: Pill, tone: 'bg-[#dcfce7] text-[#15803d]' },
  { id: 'reminders', icon: Bell, tone: 'bg-[#f0fdf4] text-[#14532d]' },
  { id: 'family', icon: Users, tone: 'bg-[#dcfce7] text-[#15803d]' },
  { id: 'nutrition', icon: Utensils, tone: 'bg-[#e6f7ed] text-[#14532d]' },
  { id: 'hospitals', icon: Building2, tone: 'bg-[#eaf4ee] text-[#15803d]' },
  { id: 'timeline', icon: Clock, tone: 'bg-[#dcfce7] text-[#166534]' },
  { id: 'summary', icon: ClipboardList, tone: 'bg-[#e6f7ed] text-[#15803d]' },
  { id: 'profile', icon: User, tone: 'bg-[#eaf4ee] text-[#14532d]' },
];

export function HomeView({
  language,
  data,
  onNavigate,
}: {
  language: Language;
  data: DashboardPayload;
  onNavigate: (section: NavSection) => void;
}) {
  const t = T[language];
  const today = getNowInTimezone(data.notificationPrefs?.timezone || 'Asia/Kolkata').date;
  const activeMeds = data.medicines.filter((m) => m.active).length;
  const todayCalories = data.foodLogs
    .filter((f) => f.date === today)
    .reduce((sum, f) => sum + (f.calories || 0), 0);
  const latestBp = data.vitals.find((v) => v.type === 'blood_pressure');
  const latestGlucose = data.vitals.find((v) => v.type === 'blood_glucose');

  return (
    <div className="space-y-8">
      {/* Clean Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-white rounded-3xl border border-[#dce6df] overflow-hidden">
        <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0e3a20] leading-tight">
            {t.heroTitle}
          </h1>
          <p className="mt-4 text-base text-[#4b6353] leading-relaxed max-w-xl">
            {t.heroSubtitle}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#166534] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              <span>{t.quickCheckSymptoms}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vitals')}
              className="min-h-[48px] px-5 py-3 rounded-xl border border-[#dce6df] bg-[#f6faf7] text-[#112217] text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#dcfce7]/50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Activity className="w-4 h-4 text-[#15803d]" />
              <span>{t.quickAddVital}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative min-h-[240px] lg:min-h-[320px] bg-gradient-to-br from-[#dcfce7] via-[#f0fdf4] to-[#ffffff]">
          <img
            src={HERO_IMG}
            alt="Doctor speaking warmly with a patient in a bright green and white clinic"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        </div>
      </section>

      {/* Full-width 4-Column Quick Snapshot Row */}
      <section aria-label={t.sections.todaySnapshot}>
        <h2 className="text-sm font-semibold text-[#4b6353] mb-3">{t.sections.todaySnapshot}</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onNavigate('vitals')}
            className="text-left p-5 rounded-2xl bg-white border border-[#dce6df] hover:border-[#15803d]/40 transition-colors cursor-pointer"
          >
            <p className="text-xs text-[#4b6353]">{t.vitals.blood_pressure}</p>
            <p className="mt-2 text-2xl font-bold text-[#0e3a20] tabular-nums">
              {latestBp ? `${latestBp.value}/${latestBp.valueSecondary ?? '-'}` : '—'}
            </p>
            <p className="mt-1 text-xs text-[#4b6353]">
              {latestBp ? latestBp.unit : t.quickAddVital}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('vitals')}
            className="text-left p-5 rounded-2xl bg-white border border-[#dce6df] hover:border-[#15803d]/40 transition-colors cursor-pointer"
          >
            <p className="text-xs text-[#4b6353]">{t.vitals.blood_glucose}</p>
            <p className="mt-2 text-2xl font-bold text-[#0e3a20] tabular-nums">
              {latestGlucose ? latestGlucose.value : '—'}
            </p>
            <p className="mt-1 text-xs text-[#4b6353]">
              {latestGlucose ? latestGlucose.unit : t.quickAddVital}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('medicines')}
            className="text-left p-5 rounded-2xl bg-white border border-[#dce6df] hover:border-[#15803d]/40 transition-colors cursor-pointer"
          >
            <p className="text-xs text-[#4b6353]">{t.nav.medicines}</p>
            <p className="mt-2 text-2xl font-bold text-[#0e3a20] tabular-nums">{activeMeds}</p>
            <p className="mt-1 text-xs text-[#4b6353]">{t.nav.reports}: {data.medicalReports.length}</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('nutrition')}
            className="text-left p-5 rounded-2xl bg-white border border-[#dce6df] hover:border-[#15803d]/40 transition-colors cursor-pointer"
          >
            <p className="text-xs text-[#4b6353]">{t.nutrition.tracker}</p>
            <p className="mt-2 text-2xl font-bold text-[#0e3a20] tabular-nums">
              {todayCalories} <span className="text-sm font-medium text-[#4b6353]">kcal</span>
            </p>
            <p className="mt-1 text-xs text-[#4b6353]">{data.timelineEvents.length} events</p>
          </button>
        </div>
      </section>

      {/* Visual Icon-First Module Tiles (Easy for any user to understand immediately) */}
      <section aria-label={t.sections.careTools}>
        <h2 className="text-lg font-semibold text-[#0e3a20] mb-4">{t.sections.careTools}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {CARE_TILES.map(({ id, icon: Icon, tone }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className="group flex items-center gap-4 p-5 rounded-2xl bg-white border border-[#dce6df] hover:border-[#15803d] hover:bg-[#f0fdf4]/40 transition-colors text-left min-h-[84px] cursor-pointer"
            >
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${tone}`}>
                <Icon className="w-7 h-7" />
              </div>
              <div className="min-w-0">
                <p className="text-base font-semibold text-[#112217] truncate">{t.nav[id]}</p>
                <p className="mt-0.5 text-sm text-[#4b6353] line-clamp-1">{t.tileHints[id]}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Quiet Android Install Card */}
      <section className="rounded-2xl bg-[#f0fdf4] border border-[#dce6df] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-[#0e3a20]">{t.sections.installTitle}</h3>
          <p className="mt-1 text-sm text-[#4b6353]">{t.sections.installSubtitle}</p>
        </div>
        <PWAInstallButton label={t.sections.installBtn} />
      </section>
    </div>
  );
}
