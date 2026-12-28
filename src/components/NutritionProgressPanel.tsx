import { Loader2, Printer, Trash2, Utensils } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api';
import type { FoodConsumptionLog, Language } from '../types';

interface ProgressDay {
  date: string;
  label: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  waterGlasses: number;
  mealsLogged: number;
}

interface ProgressResponse {
  range: 'weekly' | 'monthly';
  daily: ProgressDay[];
  summary: {
    daysWithLogs: number;
    avgCalories: number;
    avgProteinG: number;
    avgFiberG: number;
    totalWaterGlasses: number;
  };
}

export function NutritionProgressPanel({
  language,
  todayLogs,
  totals,
  onDeleteLog,
}: {
  language: Language;
  todayLogs: FoodConsumptionLog[];
  totals: { cal: number; pro: number; carb: number; fat: number; fib: number; water: number };
  onDeleteLog: (id: string) => void;
}) {
  const [range, setRange] = useState<'weekly' | 'monthly'>('weekly');
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    apiFetch<ProgressResponse>(`/api/nutrition/progress?range=${range}`)
      .then((res) => {
        if (alive) setProgress(res);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [range, todayLogs.length]);

  const labels =
    language === 'gu'
      ? {
          today: 'આજનું પોષણ',
          calories: 'કેલરી',
          protein: 'પ્રોટીન',
          carbs: 'કાર્બ્સ',
          fiber: 'ફાઇબર',
          water: 'પાણી',
          weekly: '7 દિવસ',
          monthly: '30 દિવસ',
          print: 'PDF / પ્રિન્ટ રિપોર્ટ',
          calChart: 'કેલરી અને પ્રોટીન પ્રગતિ',
          waterChart: 'પાણી પીવાનો ટ્રેક',
          mealsToday: 'આજના નોંધાયેલા ભોજન',
          empty: 'આજે હજુ કોઈ ભોજન નોંધાયું નથી. ફૂડ ડેટાબેઝ, પ્લાન અથવા ફોટો સ્કેનથી ઉમેરો.',
        }
      : language === 'hi'
        ? {
            today: 'आज का पोषण',
            calories: 'कैलोरी',
            protein: 'प्रोटीन',
            carbs: 'कार्ब्स',
            fiber: 'फाइबर',
            water: 'पानी',
            weekly: '7 दिन',
            monthly: '30 दिन',
            print: 'PDF / प्रिंट रिपोर्ट',
            calChart: 'कैलोरी और प्रोटीन प्रगति',
            waterChart: 'पानी पीने का ट्रैक',
            mealsToday: 'आज के दर्ज भोजन',
            empty: 'आज अभी कोई भोजन दर्ज नहीं हुआ है। फ़ूड डेटाबेस, प्लान या फोटो स्कैन से जोड़ें।',
          }
        : {
            today: 'Today’s Nutrition',
            calories: 'Calories',
            protein: 'Protein',
            carbs: 'Carbs',
            fiber: 'Fiber',
            water: 'Water',
            weekly: '7 Days',
            monthly: '30 Days',
            print: 'Print / Export PDF',
            calChart: 'Calorie & Protein Progress',
            waterChart: 'Daily Water Intake (Glasses)',
            mealsToday: 'Today’s Logged Meals',
            empty: 'No meals logged today yet. Pick a dish from Food Database, your plan, or scan a meal photo.',
          };

  return (
    <div className="space-y-4">
      {/* Today KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
          <p className="text-xs text-[#4b6353]">{labels.calories}</p>
          <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">{Math.round(totals.cal)}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
          <p className="text-xs text-[#4b6353]">{labels.protein}</p>
          <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">{totals.pro.toFixed(1)} g</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
          <p className="text-xs text-[#4b6353]">{labels.carbs}</p>
          <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">{totals.carb.toFixed(1)} g</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
          <p className="text-xs text-[#4b6353]">{labels.fiber}</p>
          <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">{totals.fib.toFixed(1)} g</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df] col-span-2 sm:col-span-1">
          <p className="text-xs text-[#4b6353]">{labels.water}</p>
          <p className="mt-1 text-2xl font-bold text-[#15803d] tabular-nums">{totals.water} glass</p>
        </div>
      </div>

      {/* Charts Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 p-1 bg-[#e8f2ec] rounded-xl">
          <button
            type="button"
            onClick={() => setRange('weekly')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-medium cursor-pointer ${
              range === 'weekly' ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353]'
            }`}
          >
            {labels.weekly}
          </button>
          <button
            type="button"
            onClick={() => setRange('monthly')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-medium cursor-pointer ${
              range === 'monthly' ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353]'
            }`}
          >
            {labels.monthly}
          </button>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[42px] px-4 rounded-xl border border-[#15803d]/40 bg-white text-sm font-semibold text-[#15803d] inline-flex items-center gap-2 hover:bg-[#f0fdf4] cursor-pointer print:hidden"
        >
          <Printer className="w-4 h-4" />
          <span>{labels.print}</span>
        </button>
      </div>

      {/* Recharts Progress Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0e3a20]">{labels.calChart}</h3>
            {progress && (
              <p className="text-xs text-[#4b6353] tabular-nums">
                Avg {progress.summary.avgCalories} kcal · {progress.summary.avgProteinG}g P
              </p>
            )}
          </div>
          {loading ? (
            <div className="h-[220px] flex items-center justify-center text-sm text-[#4b6353]">
              <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading chart...
            </div>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={progress?.daily || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5efe8" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#4b6353' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#4b6353' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="calories" name="Calories (kcal)" stroke="#15803d" strokeWidth={2.5} dot={{ r: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0e3a20]">{labels.waterChart}</h3>
            {progress && (
              <p className="text-xs text-[#4b6353] tabular-nums">
                Total {progress.summary.totalWaterGlasses} glasses
              </p>
            )}
          </div>
          {loading ? (
            <div className="h-[220px] flex items-center justify-center text-sm text-[#4b6353]">
              <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading chart...
            </div>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={progress?.daily || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5efe8" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#4b6353' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4b6353' }} />
                  <Tooltip />
                  <Bar dataKey="waterGlasses" name="Water (glasses)" fill="#15803d" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Today's Meals Log */}
      <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#dce6df] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0e3a20]">{labels.mealsToday}</h3>
          <span className="text-xs text-[#4b6353] tabular-nums">{todayLogs.length} entries</span>
        </div>
        <div className="divide-y divide-[#dce6df]">
          {todayLogs.length === 0 ? (
            <p className="p-6 text-sm text-[#4b6353]">{labels.empty}</p>
          ) : (
            todayLogs.map((l) => (
              <div key={l.id} className="p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Utensils className="w-4 h-4 text-[#15803d] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#112217] truncate">{l.foodName}</p>
                    <p className="text-xs text-[#4b6353] tabular-nums">
                      {l.mealType} · {l.serving} · P {l.proteinG || 0}g · C {l.carbsG || 0}g · F {l.fatG || 0}g · {l.isPhotoEstimate ? 'Estimated from photo' : 'Database value'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold tabular-nums text-[#0e3a20]">{l.calories} kcal</span>
                  <button
                    type="button"
                    onClick={() => onDeleteLog(l.id)}
                    className="min-h-[36px] min-w-[36px] rounded-lg border border-red-200 text-red-700 inline-flex items-center justify-center hover:bg-red-50 cursor-pointer print:hidden"
                    aria-label="Delete meal log"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
