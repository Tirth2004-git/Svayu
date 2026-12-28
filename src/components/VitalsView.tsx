import {
  Activity,
  Download,
  Droplets,
  HeartPulse,
  Loader2,
  Plus,
  Ruler,
  Scale,
  Stethoscope,
  Thermometer,
  Trash2,
  Wind,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AI_TEXT } from '../lib/aiText';
import { apiFetch } from '../lib/api';
import { T } from '../lib/i18n';
import type { KnowledgeSource, Language, PatientProfile, ReadingAlert, VitalRecord, VitalType } from '../types';
import { EmergencyBanner } from './EmergencyBanner';
import { SourceList } from './SourceList';

const VITALS_IMG = '/src/assets/images/vitals_smartwatch_bp_1798128682832.jpg';

const VITAL_META: Array<{
  type: VitalType;
  icon: typeof HeartPulse;
  defaultUnit: string;
  placeholder: string;
}> = [
  { type: 'heart_rate', icon: HeartPulse, defaultUnit: 'BPM', placeholder: 'e.g., 72' },
  { type: 'blood_pressure', icon: Activity, defaultUnit: 'mmHg', placeholder: 'Systolic (e.g., 120)' },
  { type: 'blood_glucose', icon: Droplets, defaultUnit: 'mg/dL', placeholder: 'e.g., 98' },
  { type: 'temperature', icon: Thermometer, defaultUnit: '°C', placeholder: 'e.g., 36.8' },
  { type: 'spo2', icon: Wind, defaultUnit: '%', placeholder: 'e.g., 98' },
  { type: 'weight', icon: Scale, defaultUnit: 'kg', placeholder: 'e.g., 68' },
  { type: 'height', icon: Ruler, defaultUnit: 'cm', placeholder: 'e.g., 170' },
  { type: 'bmi', icon: Activity, defaultUnit: 'kg/m²', placeholder: 'Auto-calculated' },
];

function bmiCategory(val: number): string {
  if (val < 18.5) return 'Underweight (WHO adult ref)';
  if (val < 25) return 'Normal range (WHO adult ref)';
  if (val < 30) return 'Overweight (WHO adult ref)';
  return 'Obesity range (WHO adult ref)';
}

export function VitalsView({
  language,
  vitals,
  profile,
  onRefresh,
}: {
  language: Language;
  vitals: VitalRecord[];
  profile: PatientProfile;
  onRefresh: () => void;
}) {
  const t = T[language];
  const aiText = AI_TEXT[language].vitals;
  const [selectedType, setSelectedType] = useState<VitalType>('blood_pressure');
  const [showForm, setShowForm] = useState(false);
  const [value, setValue] = useState('');
  const [valueSecondary, setValueSecondary] = useState('');
  const [unit, setUnit] = useState('mmHg');
  const [context, setContext] = useState('Resting / sitting');
  const [source, setSource] = useState<'self_reported' | 'device'>('self_reported');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{
    overview: string;
    urgentFlag: boolean;
    trends: string[];
    abnormalReadings: string[];
    nextSteps: string[];
    sources?: KnowledgeSource[];
  } | null>(null);
  const [alert, setAlert] = useState<ReadingAlert | null>(null);
  const [range, setRange] = useState<'all' | '7d' | '30d' | '180d'>('all');

  const openAdd = (type: VitalType) => {
    setSelectedType(type === 'bmi' ? 'weight' : type);
    const meta = VITAL_META.find((m) => m.type === (type === 'bmi' ? 'weight' : type));
    setUnit(meta?.defaultUnit || '');
    setValue('');
    setValueSecondary('');
    setNotes('');
    setError('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Please enter a valid positive number.');
      return;
    }
    if (selectedType === 'blood_pressure') {
      const sec = Number(valueSecondary);
      if (!Number.isFinite(sec) || sec <= 0) {
        setError('Please enter both systolic and diastolic blood pressure.');
        return;
      }
    }
    setSaving(true);
    setError('');
    try {
      const saved = await apiFetch<{ alert?: ReadingAlert | null }>('/api/vitals', {
        method: 'POST',
        body: JSON.stringify({
          type: selectedType,
          value: num,
          valueSecondary: selectedType === 'blood_pressure' ? Number(valueSecondary) : undefined,
          unit,
          source,
          context,
          notes,
        }),
      });
      setAlert(saved?.alert ?? null);
      setShowForm(false);
      setValue('');
      setValueSecondary('');
      setNotes('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save reading');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/vitals/${id}`, { method: 'DELETE' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete reading');
    }
  };

  const handleAnalyze = async () => {
    setAiLoading(true);
    setError('');
    try {
      const res = await apiFetch<NonNullable<typeof aiResult>>('/api/ai/vitals-analysis', {
        method: 'POST',
        body: JSON.stringify({ language }),
      });
      setAiResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze vitals');
    } finally {
      setAiLoading(false);
    }
  };

  const exportCsv = () => {
    const header = 'Date,Type,Value,Secondary,Unit,Source,Context,Notes\n';
    const rows = vitals
      .map((v) =>
        [
          v.measuredAt,
          v.type,
          v.value,
          v.valueSecondary ?? '',
          v.unit,
          v.source,
          `"${(v.context || '').replace(/"/g, '""')}"`,
          `"${(v.notes || '').replace(/"/g, '""')}"`,
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `svayu-vitals-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredChartData = useMemo(() => {
    const now = Date.now();
    const daysMs =
      range === '7d' ? 7 * 86400000 : range === '30d' ? 30 * 86400000 : range === '180d' ? 180 * 86400000 : Infinity;
    return vitals
      .filter((v) => v.type === selectedType && now - new Date(v.measuredAt).getTime() <= daysMs)
      .slice()
      .reverse()
      .map((v) => ({
        date: v.measuredAt.slice(5, 10),
        value: v.value,
        diastolic: v.valueSecondary,
      }));
  }, [vitals, selectedType, range]);

  const currentBmi =
    profile.heightCm && profile.weightKg
      ? Number((profile.weightKg / Math.pow(profile.heightCm / 100, 2)).toFixed(1))
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{t.vitals.title}</h1>
          <p className="mt-1 text-sm text-[#4b6353] max-w-2xl">{t.vitals.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openAdd(selectedType)}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t.vitals.addReading}</span>
          </button>
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={aiLoading || vitals.length === 0}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#dce6df] bg-white text-sm font-medium text-[#0e3a20] inline-flex items-center gap-2 hover:bg-[#f0fdf4] disabled:opacity-50 cursor-pointer"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stethoscope className="w-4 h-4 text-[#15803d]" />}
            <span>{t.vitals.analyzeAI}</span>
          </button>
          {vitals.length > 0 && (
            <button
              type="button"
              onClick={exportCsv}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#dce6df] bg-white text-sm font-medium text-[#4b6353] inline-flex items-center gap-1.5 hover:bg-[#f0fdf4] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">{error}</p>
      )}

      {alert && (
        <div className="space-y-3">
          <p
            role="alert"
            className="text-sm font-medium text-red-900 bg-red-50 border border-red-200 rounded-xl px-4 py-3"
          >
            {alert.message[language]}{' '}
            <a href={alert.source.url} target="_blank" rel="noopener noreferrer" className="text-xs underline">
              {alert.source.title}
            </a>
          </p>
          {alert.level === 'emergency' && <EmergencyBanner language={language} compact />}
        </div>
      )}

      {aiResult && (
        <div className="space-y-3">
          {aiResult.urgentFlag && <EmergencyBanner language={language} compact />}
          <section className="rounded-2xl bg-white border border-[#15803d]/30 p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#0e3a20]">{aiText.review}</h2>
            <p className="text-sm text-[#112217] leading-relaxed">{aiResult.overview}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs font-semibold text-[#15803d] mb-1">{aiText.trends}</p>
                <ul className="list-disc list-inside space-y-1 text-[#112217]">
                  {aiResult.trends.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#4b6353] mb-1">{aiText.followUp}</p>
                <ul className="list-disc list-inside space-y-1 text-[#112217]">
                  {aiResult.nextSteps.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              </div>
            </div>
            {aiResult.abnormalReadings.length > 0 && (
              <div className="text-sm">
                <p className="text-xs font-semibold text-amber-800 mb-1">{aiText.abnormal}</p>
                <ul className="list-disc list-inside space-y-1 text-[#112217]">
                  {aiResult.abnormalReadings.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              </div>
            )}
            <SourceList sources={aiResult.sources ?? []} language={language} />
          </section>
        </div>
      )}

      {/* 8 Vital Parameter Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {VITAL_META.map(({ type, icon: Icon, defaultUnit }) => {
          const latest = vitals.find((v) => v.type === type);
          const active = selectedType === type;
          const displayVal =
            type === 'bmi'
              ? latest?.value ?? currentBmi ?? '—'
              : latest
              ? type === 'blood_pressure'
                ? `${latest.value}/${latest.valueSecondary ?? '-'}`
                : latest.value
              : '—';
          return (
            <button
              key={type}
              type="button"
              onClick={() => setSelectedType(type)}
              className={`text-left p-4 rounded-2xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#f0fdf4] border-[#15803d]'
                  : 'bg-white border-[#dce6df] hover:border-[#15803d]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <Icon className="w-5 h-5 text-[#15803d]" />
                <span className="text-[11px] text-[#4b6353]">{latest?.unit || defaultUnit}</span>
              </div>
              <p className="mt-3 text-xs text-[#4b6353]">{t.vitals[type]}</p>
              <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">{displayVal}</p>
              <p className="mt-1 text-[11px] text-[#4b6353] truncate">
                {type === 'bmi' && (latest?.value ?? currentBmi)
                  ? bmiCategory(Number(latest?.value ?? currentBmi))
                  : latest
                  ? `${latest.source === 'doctor_entered' ? t.vitals.doctorEntered : latest.source === 'device' ? t.vitals.device : t.vitals.selfReported}`
                  : 'Not recorded'}
              </p>
            </button>
          );
        })}
      </div>

      {/* Add Reading Modal / Inline Panel */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-white border border-[#15803d]/40 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0e3a20]">
              {t.vitals.addReading}: {t.vitals[selectedType]}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-sm text-[#4b6353] hover:text-[#112217] cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">Parameter</label>
              <select
                value={selectedType}
                onChange={(e) => {
                  const next = e.target.value as VitalType;
                  setSelectedType(next);
                  const m = VITAL_META.find((x) => x.type === next);
                  if (m) setUnit(m.defaultUnit);
                }}
                className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              >
                {VITAL_META.filter((m) => m.type !== 'bmi').map((m) => (
                  <option key={m.type} value={m.type}>{t.vitals[m.type]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">
                {selectedType === 'blood_pressure' ? 'Systolic (top)' : 'Value'}
              </label>
              <input
                type="number"
                step="any"
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={VITAL_META.find((m) => m.type === selectedType)?.placeholder}
                className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums"
              />
            </div>
            {selectedType === 'blood_pressure' && (
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Diastolic (bottom)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={valueSecondary}
                  onChange={(e) => setValueSecondary(e.target.value)}
                  placeholder="e.g., 80"
                  className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums"
                />
              </div>
            )}
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              >
                {selectedType === 'temperature' ? (
                  <>
                    <option value="°C">°C</option>
                    <option value="°F">°F</option>
                  </>
                ) : selectedType === 'blood_glucose' ? (
                  <>
                    <option value="mg/dL">mg/dL</option>
                    <option value="mmol/L">mmol/L</option>
                  </>
                ) : (
                  <option value={unit}>{unit}</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">Source</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as typeof source)}
                className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              >
                <option value="self_reported">{t.vitals.selfReported}</option>
                <option value="device">{t.vitals.device}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">Context / Site</label>
              <input
                type="text"
                value={context}
                onChange={(e) => setContext(e.target.value)}
                placeholder="Fasting, Post-meal, Left arm, Oral..."
                className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#4b6353] mb-1">Notes (optional)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any symptoms or device name"
                className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#15803d] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Real Reading'}
            </button>
          </div>
        </form>
      )}

      {/* Trend Graph + Device Photo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-8 rounded-2xl bg-white border border-[#dce6df] p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-[#0e3a20]">
              {t.vitals[selectedType]} History
            </h2>
            <div className="flex items-center gap-1 p-1 bg-[#f0fdf4] rounded-lg border border-[#dce6df]">
              {(['7d', '30d', '180d', 'all'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    range === r ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353]'
                  }`}
                >
                  {r === 'all' ? 'All' : r}
                </button>
              ))}
            </div>
          </div>
          {filteredChartData.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex items-center justify-center text-sm text-[#4b6353] text-center px-4">
              {t.vitals.noReadings}
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={filteredChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5efe8" />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#4b6353' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#4b6353' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="value" stroke="#15803d" strokeWidth={2.5} dot={{ r: 4 }} />
                  {selectedType === 'blood_pressure' && (
                    <Line type="monotone" dataKey="diastolic" stroke="#4b6353" strokeWidth={2} dot={{ r: 3 }} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 rounded-2xl bg-white border border-[#dce6df] overflow-hidden flex flex-col">
          <div className="h-44 bg-[#f0fdf4]">
            <img
              src={VITALS_IMG}
              alt="Digital blood pressure monitor, pulse oximeter, and green health band"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
            />
          </div>
          <div className="p-4 flex-1 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#0e3a20]">Compatible Devices</h3>
              <p className="mt-1 text-xs text-[#4b6353] leading-relaxed">
                Ready for Bluetooth BP monitors, glucometers, pulse oximeters, digital thermometers, and Android Health Connect. Svayu stores only real measured values.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Dated Readings Table */}
      <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#dce6df]">
          <h2 className="text-base font-semibold text-[#0e3a20]">Recorded History</h2>
        </div>
        {vitals.length === 0 ? (
          <p className="p-6 text-sm text-[#4b6353]">{t.vitals.noReadings}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#f6faf7] text-xs text-[#4b6353] border-b border-[#dce6df]">
                <tr>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Parameter</th>
                  <th className="py-3 px-4 font-medium text-right">Reading</th>
                  <th className="py-3 px-4 font-medium">Source</th>
                  <th className="py-3 px-4 font-medium">Context</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dce6df]">
                {vitals.slice(0, 30).map((v) => (
                  <tr key={v.id} className="hover:bg-[#f6faf7]/70">
                    <td className="py-3 px-4 tabular-nums text-[#4b6353] whitespace-nowrap">
                      {new Date(v.measuredAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#112217]">{t.vitals[v.type]}</td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#0e3a20] whitespace-nowrap">
                      {v.type === 'blood_pressure' ? `${v.value}/${v.valueSecondary}` : v.value} {v.unit}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4b6353] whitespace-nowrap">
                      {v.source === 'doctor_entered'
                        ? t.vitals.doctorEntered
                        : v.source === 'device'
                        ? t.vitals.device
                        : t.vitals.selfReported}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4b6353]">{v.context || '—'}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(v.id)}
                        aria-label="Delete reading"
                        className="p-2 text-[#4b6353] hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
