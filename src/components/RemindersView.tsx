import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  Clock,
  Droplets,
  Edit3,
  Pause,
  Pill,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Utensils,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../lib/api';
import {
  clearFiredKeysForItem,
  COMMON_TIMEZONES,
  diagnoseNotificationPermission,
  fireSmartNotification,
  generateWaterSlots,
  getNowInTimezone,
  MEAL_LABELS,
  NOTIF_TEXT,
  playChannelSound,
  requestNotificationPermissionDetailed,
  speakReminderVoice,
  timeToMinutes,
} from '../lib/notifications';
import { enablePush } from '../lib/push';
import { ClosedAppReminders } from './ClosedAppReminders';
import type {
  DashboardPayload,
  DietReminderSchedule,
  FrequencyPreset,
  Language,
  MedicineFormType,
  MedicineItem,
  NotificationPreferences,
  NotificationSound,
  WaterReminderConfig,
} from '../types';

const PRESET_TIMES: Record<Exclude<FrequencyPreset, 'custom'>, { label: string; times: string[] }> = {
  once: { label: 'Once daily', times: ['08:00'] },
  twice: { label: 'Twice daily', times: ['08:00', '20:00'] },
  thrice: { label: 'Three times daily', times: ['08:00', '14:00', '20:00'] },
  four: { label: 'Four times daily', times: ['08:00', '12:00', '16:00', '20:00'] },
};

const MED_TYPES: Array<{ value: MedicineFormType; label: string }> = [
  { value: 'tablet', label: 'Tablet' },
  { value: 'capsule', label: 'Capsule' },
  { value: 'syrup', label: 'Syrup' },
  { value: 'drops', label: 'Drops' },
  { value: 'injection', label: 'Injection' },
  { value: 'inhaler', label: 'Inhaler' },
  { value: 'powder', label: 'Powder' },
  { value: 'ointment', label: 'Ointment' },
  { value: 'other', label: 'Other' },
];

interface ReportDay {
  date: string;
  label: string;
  medExpected: number;
  medTaken: number;
  medMissed: number;
  medAdherence: number | null;
  dietExpected: number;
  dietCompleted: number;
  dietSkipped: number;
  dietAdherence: number;
  waterCompleted: number;
  waterGoal: number;
}

interface ReportPayload {
  range: 'weekly' | 'monthly';
  daily: ReportDay[];
  summary: {
    totalMedTaken: number;
    totalMedExpected: number;
    totalDietCompleted: number;
    totalDietExpected: number;
    totalWaterGlasses: number;
  };
}

function slotFor(hhmm: string): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = Number((hhmm || '08:00').split(':')[0]);
  if (h >= 4 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'night';
}

export function RemindersView({
  language,
  data,
  onRefresh,
}: {
  language: Language;
  data: DashboardPayload;
  onRefresh: () => void;
}) {
  const [tab, setTab] = useState<'dashboard' | 'medicines' | 'diet' | 'settings'>('dashboard');
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [notifReport, setNotifReport] = useState(() => diagnoseNotificationPermission());
  const notifPerm = notifReport.permission;
  const [secStatus, setSecStatus] = useState<{
    encryptionConfigured: boolean;
    smsConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    apiFetch<{ encryptionConfigured: boolean; smsConfigured: boolean }>('/api/reminders/security-status')
      .then(setSecStatus)
      .catch(() => {});
  }, []);

  // Medicine Add/Edit form state
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medName, setMedName] = useState('');
  const [medType, setMedType] = useState<MedicineFormType>('tablet');
  const [medStrength, setMedStrength] = useState('');
  const [medDose, setMedDose] = useState('');
  const [freqPreset, setFreqPreset] = useState<FrequencyPreset>('twice');
  const [reminderTimes, setReminderTimes] = useState<string[]>(['08:00', '20:00']);
  const [foodTiming, setFoodTiming] = useState<'before_food' | 'after_food' | 'with_food'>('after_food');
  const [startDate, setStartDate] = useState(() =>
    getNowInTimezone(data.notificationPrefs?.timezone || 'Asia/Kolkata').date
  );
  const [endDate, setEndDate] = useState('');
  const [doctor, setDoctor] = useState('');
  const [instructions, setInstructions] = useState('');
  const [savingMed, setSavingMed] = useState(false);

  // Diet & Water local draft state
  const [waterDraft, setWaterDraft] = useState<WaterReminderConfig>(data.waterConfig);
  const [prefsDraft, setPrefsDraft] = useState<NotificationPreferences>(data.notificationPrefs);
  const [syncingPlan, setSyncingPlan] = useState(false);
  const [reportRange, setReportRange] = useState<'weekly' | 'monthly'>('weekly');
  const [reportData, setReportData] = useState<ReportPayload | null>(null);
  const [snoozePickerKey, setSnoozePickerKey] = useState<string | null>(null);

  useEffect(() => {
    setWaterDraft(data.waterConfig);
  }, [data.waterConfig]);

  useEffect(() => {
    setPrefsDraft(data.notificationPrefs);
  }, [data.notificationPrefs]);

  const loadReports = useCallback(async (range: 'weekly' | 'monthly') => {
    try {
      const res = await apiFetch<ReportPayload>(`/api/reminders/reports?range=${range}`);
      setReportData(res);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    if (tab === 'diet' || tab === 'medicines' || tab === 'dashboard') {
      loadReports(reportRange);
    }
  }, [tab, reportRange, loadReports, data.medicationLogs.length, data.dietReminderLogs.length, data.waterLogs.length]);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setError('');
    window.setTimeout(() => setStatusMsg(''), 3200);
  };

  const tz = data.notificationPrefs?.timezone || 'Asia/Kolkata';
  const notifLang = data.notificationPrefs?.language || language;
  const copy = NOTIF_TEXT[notifLang];
  const now = getNowInTimezone(tz);
  const missedAfter = data.notificationPrefs?.missedAlertAfterMinutes || 30;

  // Build unified today's schedule for the Dashboard
  const todaySchedule = useMemo(() => {
    const medEntries: Array<{
      key: string;
      med: MedicineItem;
      time: string;
      status: 'taken' | 'missed' | 'skipped_instructed' | 'delayed' | 'pending' | 'upcoming' | 'due';
      snoozedUntil?: string;
    }> = [];

    for (const med of data.medicines) {
      if (med.discontinued || med.paused || med.enabled === false) continue;
      if (med.startDate && now.date < med.startDate) continue;
      if (med.endDate && now.date > med.endDate) continue;

      const times = med.reminderTimes && med.reminderTimes.length > 0 ? med.reminderTimes : ['08:00'];
      for (const hhmm of times) {
        const log = data.medicationLogs.find(
          (l) => l.medicineId === med.id && l.date === now.date && l.reminderTime === hhmm
        );
        const diff = now.minutes - timeToMinutes(hhmm);
        let status: (typeof medEntries)[number]['status'] = 'upcoming';
        if (log) status = log.status;
        else if (diff >= missedAfter) status = 'pending';
        else if (diff >= 0) status = 'due';
        medEntries.push({
          key: `med:${med.id}:${hhmm}`,
          med,
          time: hhmm,
          status,
          snoozedUntil: log?.snoozedUntil,
        });
      }
    }
    medEntries.sort((a, b) => a.time.localeCompare(b.time));

    const dietEntries = data.dietReminders
      .filter((r) => r.enabled)
      .map((rem) => {
        const log = data.dietReminderLogs.find((l) => l.reminderId === rem.id && l.date === now.date);
        const diff = now.minutes - timeToMinutes(rem.time);
        let status: 'completed' | 'skipped' | 'snoozed' | 'missed' | 'pending' | 'upcoming' | 'due' = 'upcoming';
        if (log) status = log.status;
        else if (diff >= missedAfter) status = 'pending';
        else if (diff >= 0) status = 'due';
        return { key: `diet:${rem.id}`, rem, time: rem.time, status, snoozedUntil: log?.snoozedUntil };
      })
      .sort((a, b) => a.time.localeCompare(b.time));

    const waterSlots = data.waterConfig?.enabled ? generateWaterSlots(data.waterConfig) : [];
    const waterEntries = waterSlots.map((hhmm) => {
      const log = data.waterLogs.find((l) => l.date === now.date && l.scheduledTime === hhmm);
      const diff = now.minutes - timeToMinutes(hhmm);
      let status: 'completed' | 'skipped' | 'snoozed' | 'missed' | 'upcoming' | 'due' = 'upcoming';
      if (log) status = log.status;
      else if (diff >= 0 && diff <= 45) status = 'due';
      return { key: `water:${hhmm}`, time: hhmm, status };
    });

    const completedCount =
      medEntries.filter((e) => e.status === 'taken').length +
      dietEntries.filter((e) => e.status === 'completed').length;
    const totalCount = medEntries.length + dietEntries.length;
    const missedCount =
      medEntries.filter((e) => e.status === 'missed' || e.status === 'pending').length +
      dietEntries.filter((e) => e.status === 'missed' || e.status === 'pending').length;
    const upcomingCount =
      medEntries.filter((e) => e.status === 'upcoming' || e.status === 'due' || e.status === 'delayed').length +
      dietEntries.filter((e) => e.status === 'upcoming' || e.status === 'due' || e.status === 'snoozed').length;

    const waterDone = waterEntries.filter((w) => w.status === 'completed').length;
    const adherencePct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return { medEntries, dietEntries, waterEntries, completedCount, totalCount, missedCount, upcomingCount, waterDone, adherencePct };
  }, [data.medicines, data.medicationLogs, data.dietReminders, data.dietReminderLogs, data.waterConfig, data.waterLogs, now.date, now.minutes, missedAfter]);

  // Actions
  const logMed = async (med: MedicineItem, time: string, status: 'taken' | 'missed' | 'skipped_instructed' | 'delayed', snoozeMinutes?: number) => {
    try {
      await apiFetch('/api/medicines/log', {
        method: 'POST',
        body: JSON.stringify({
          medicineId: med.id,
          slot: slotFor(time),
          reminderTime: time,
          date: now.date,
          status,
          snoozeMinutes,
        }),
      });
      setSnoozePickerKey(null);
      flash(
        status === 'taken'
          ? `Marked ${med.name} (${time}) as taken.`
          : status === 'delayed'
            ? `Snoozed ${med.name} for ${snoozeMinutes} min.`
            : `Updated ${med.name} (${time}).`
      );
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update medicine log.');
    }
  };

  const logDiet = async (rem: DietReminderSchedule, status: 'completed' | 'skipped' | 'snoozed' | 'missed', snoozeMinutes?: number) => {
    try {
      await apiFetch('/api/reminders/diet/log', {
        method: 'POST',
        body: JSON.stringify({ reminderId: rem.id, date: now.date, status, snoozeMinutes }),
      });
      setSnoozePickerKey(null);
      flash(
        status === 'completed'
          ? `${rem.label} marked completed.`
          : status === 'snoozed'
            ? `Snoozed ${rem.label} for ${snoozeMinutes} min.`
            : `${rem.label} skipped.`
      );
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log diet reminder.');
    }
  };

  const logWater = async (time: string, status: 'completed' | 'skipped' | 'snoozed', snoozeMinutes?: number) => {
    try {
      await apiFetch('/api/reminders/water/log', {
        method: 'POST',
        body: JSON.stringify({ scheduledTime: time, date: now.date, status, snoozeMinutes }),
      });
      flash(status === 'completed' ? `Logged 1 glass (${data.waterConfig.glassMl} ml) at ${time}.` : `Water reminder updated.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log water.');
    }
  };

  const resetMedForm = () => {
    setEditingMedId(null);
    setMedName('');
    setMedType('tablet');
    setMedStrength('');
    setMedDose('');
    setFreqPreset('twice');
    setReminderTimes(['08:00', '20:00']);
    setFoodTiming('after_food');
    setStartDate(getNowInTimezone(tz).date);
    setEndDate('');
    setDoctor('');
    setInstructions('');
  };

  const startEditMed = (med: MedicineItem) => {
    setEditingMedId(med.id);
    setMedName(med.name);
    setMedType(med.medicineType || 'tablet');
    setMedStrength(med.strength || '');
    setMedDose(med.prescribedDose);
    setFreqPreset(med.frequencyPreset || 'custom');
    setReminderTimes(med.reminderTimes && med.reminderTimes.length > 0 ? [...med.reminderTimes] : ['08:00']);
    setFoodTiming(med.foodTiming);
    setStartDate(med.startDate || getNowInTimezone(tz).date);
    setEndDate(med.endDate || '');
    setDoctor(med.prescribingDoctor || '');
    setInstructions(med.instructions || '');
    setTab('medicines');
  };

  const applyPreset = (preset: FrequencyPreset) => {
    setFreqPreset(preset);
    if (preset !== 'custom') {
      setReminderTimes([...PRESET_TIMES[preset].times]);
    }
  };

  const saveMedicineReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medName.trim() || reminderTimes.length === 0) {
      setError('Enter medicine name and at least one reminder time.');
      return;
    }
    setSavingMed(true);
    setError('');
    const freqLabel = freqPreset === 'custom' ? `Custom (${reminderTimes.length}x/day)` : PRESET_TIMES[freqPreset].label;
    const payload = {
      name: medName.trim(),
      medicineType: medType,
      strength: medStrength.trim(),
      prescribedDose: medDose.trim(),
      frequency: freqLabel,
      frequencyPreset: freqPreset,
      reminderTimes: Array.from(new Set(reminderTimes)).sort(),
      slots: Array.from(new Set(reminderTimes.map(slotFor))),
      foodTiming,
      startDate,
      endDate,
      prescribingDoctor: doctor.trim(),
      instructions: instructions.trim(),
      enabled: true,
    };

    try {
      if (editingMedId) {
        await apiFetch(`/api/medicines/${editingMedId}`, { method: 'PUT', body: JSON.stringify(payload) });
        clearFiredKeysForItem(`medicine:${editingMedId}`);
        flash('Medicine reminder schedule updated.');
      } else {
        await apiFetch('/api/medicines', { method: 'POST', body: JSON.stringify(payload) });
        flash('Medicine reminder saved and armed.');
      }
      resetMedForm();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save medicine reminder.');
    } finally {
      setSavingMed(false);
    }
  };

  const patchMedicine = async (id: string, body: Record<string, unknown>, msg: string) => {
    try {
      await apiFetch(`/api/medicines/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      flash(msg);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update reminder.');
    }
  };

  const deleteMedicine = async (id: string) => {
    try {
      await apiFetch(`/api/medicines/${id}`, { method: 'DELETE' });
      if (editingMedId === id) resetMedForm();
      flash('Medicine reminder deleted.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete reminder.');
    }
  };

  const updateDietReminder = async (id: string, body: Partial<DietReminderSchedule>, msg?: string) => {
    try {
      await apiFetch(`/api/reminders/diet/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      if (msg) flash(msg);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save meal reminder.');
    }
  };

  const syncFromDietPlan = async () => {
    setSyncingPlan(true);
    setError('');
    try {
      const res = await apiFetch<{ updatedCount: number; planLabel: string }>('/api/reminders/diet/sync-plan', {
        method: 'POST',
      });
      flash(`Synced ${res.updatedCount} meal reminders from ${res.planLabel}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sync diet plan.');
    } finally {
      setSyncingPlan(false);
    }
  };

  const saveWaterConfig = async () => {
    try {
      await apiFetch('/api/reminders/water-config', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: waterDraft.enabled,
          intervalMinutes: Number(waterDraft.intervalMinutes),
          startTime: waterDraft.startTime,
          endTime: waterDraft.endTime,
          dailyGoalGlasses: Number(waterDraft.dailyGoalGlasses),
          glassMl: Number(waterDraft.glassMl),
        }),
      });
      flash('Water drinking reminder schedule saved.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save water settings.');
    }
  };

  const savePrefs = async (next: Partial<NotificationPreferences>) => {
    const merged = { ...prefsDraft, ...next };
    setPrefsDraft(merged);
    try {
      await apiFetch('/api/reminders/prefs', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      flash('Notification settings saved.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.');
    }
  };

  const requestPerm = async () => {
    setError('');
    const report = await requestNotificationPermissionDetailed();
    if (report.permission === 'granted') {
      await enablePush().catch(() => {}); // The settings tab shows whether this device is on
    }
    setNotifReport({ ...report });
    if (report.permission === 'granted') {
      flash(report.guidance);
    } else {
      setError(report.guidance);
    }
  };

  const testVoiceReminder = () => {
    setError('');
    const sample =
      notifLang === 'gu'
        ? 'દવાનું રિમાઇન્ડર. સવારની દવા લેવાનો સમય થયો છે.'
        : notifLang === 'hi'
          ? 'दवा रिमाइंडर। सुबह की दवा लेने का समय हो गया है।'
          : 'Medicine reminder. It is time to take your morning dose.';
    const res = speakReminderVoice(sample, notifLang);
    if (res.ok) {
      flash(`Playing voice reminder in ${notifLang === 'gu' ? 'Gujarati' : notifLang === 'hi' ? 'Hindi' : 'English'}.`);
    } else {
      setError(res.error || 'Voice playback failed on this device.');
    }
  };

  const sendChannelTest = async (channel: 'medicine' | 'diet' | 'water') => {
    setError('');
    const title =
      channel === 'medicine'
        ? copy.medTitle('Morning Dose')
        : channel === 'diet'
          ? copy.dietTitle(MEAL_LABELS[notifLang].breakfast)
          : copy.waterTitle;
    const body =
      channel === 'medicine'
        ? copy.medBody('1 tablet', copy.foodTiming.after_food, now.hhmm, 'Morning Dose')
        : channel === 'diet'
          ? 'Moong chilla or poha with vegetables & curd'
          : copy.waterBody(data.waterConfig.glassMl);

    const result = await fireSmartNotification({
      alert: {
        key: `test-${channel}-${Date.now()}`,
        channel,
        itemId: channel,
        title,
        body,
        time: now.hhmm,
        date: now.date,
        firedAt: Date.now(),
      },
      prefs: prefsDraft,
      endpoint: '/api/reminders/prefs',
      bodyPayload: {},
    });
    if (result.ok) {
      flash(`Sent real ${channel} alert${result.voicePlayed ? ' with voice reminder' : ''}.`);
    } else {
      setError(result.error || 'Could not display system notification. Sound & voice alerts remain active.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">Smart Reminders & Alerts</h1>
          <p className="mt-1 text-sm text-[#4b6353] max-w-2xl">
            Automated medicine, meal, and water schedules with Taken, Snooze (5/10/15m), Skip actions, adherence reports, and Gujarati/Hindi/English alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={requestPerm}
          className={`min-h-[42px] px-4 rounded-xl border text-sm font-medium inline-flex items-center gap-2 cursor-pointer ${
            notifPerm === 'granted'
              ? 'bg-[#f0fdf4] border-[#15803d]/30 text-[#15803d]'
              : 'bg-white border-[#dce6df] text-[#0e3a20] hover:bg-[#f0fdf4]'
          }`}
        >
          {notifPerm === 'granted' ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          <span>{notifPerm === 'granted' ? 'Alerts Active' : 'Allow Notifications'}</span>
        </button>
      </div>

      {statusMsg && (
        <p className="text-sm text-[#15803d] bg-[#f0fdf4] border border-[#dce6df] rounded-xl px-4 py-2.5">
          {statusMsg}
        </p>
      )}
      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
          {error}
        </p>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-[#e8f2ec] rounded-xl w-fit">
        {([
          { id: 'dashboard', label: 'Today Dashboard', icon: Clock },
          { id: 'medicines', label: 'Medicine Schedules', icon: Pill },
          { id: 'diet', label: 'Diet & Water', icon: Utensils },
          { id: 'settings', label: 'Notification Settings', icon: Settings },
        ] as const).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === id ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353] hover:text-[#112217]'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ---------- TAB 1: DAILY DASHBOARD ---------- */}
      {tab === 'dashboard' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs text-[#4b6353]">Daily Adherence</p>
              <p className="mt-1 text-2xl font-bold text-[#15803d] tabular-nums">{todaySchedule.adherencePct}%</p>
              <div className="mt-2 h-1.5 w-full rounded-full bg-[#e8f2ec] overflow-hidden">
                <div className="h-full bg-[#15803d] rounded-full" style={{ width: `${todaySchedule.adherencePct}%` }} />
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs text-[#4b6353]">Completed Today</p>
              <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">
                {todaySchedule.completedCount} / {todaySchedule.totalCount}
              </p>
              <p className="mt-1 text-xs text-[#4b6353] tabular-nums">
                Water {todaySchedule.waterDone}/{data.waterConfig.dailyGoalGlasses} glasses
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs text-[#4b6353]">Upcoming / Due</p>
              <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">{todaySchedule.upcomingCount}</p>
              <p className="mt-1 text-xs text-[#4b6353] tabular-nums">{now.hhmm} ({tz})</p>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs text-[#4b6353]">Missed / Pending</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${todaySchedule.missedCount > 0 ? 'text-red-700' : 'text-[#0e3a20]'}`}>
                {todaySchedule.missedCount}
              </p>
              <p className="mt-1 text-xs text-[#4b6353]">Unanswered past {missedAfter}m</p>
            </div>
          </div>

          {todaySchedule.missedCount > 0 && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-2.5 text-sm text-amber-900">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
              <div>
                <p className="font-semibold">You have {todaySchedule.missedCount} unanswered reminder(s) past scheduled time.</p>
                <p className="text-xs mt-0.5">Mark each item below as Taken/Completed, Snooze, or Skip to keep your adherence log accurate.</p>
              </div>
            </div>
          )}

          {/* Today's Medicine Schedule */}
          <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#dce6df] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Pill className="w-4 h-4 text-[#15803d]" />
                <h2 className="text-base font-semibold text-[#0e3a20]">Today’s Medicine Schedule</h2>
              </div>
              <button
                type="button"
                onClick={() => setTab('medicines')}
                className="text-xs font-semibold text-[#15803d] cursor-pointer"
              >
                + Manage Schedules
              </button>
            </div>
            {todaySchedule.medEntries.length === 0 ? (
              <p className="p-5 text-sm text-[#4b6353]">No active medicine reminders for today. Add one under Medicine Schedules.</p>
            ) : (
              <div className="divide-y divide-[#dce6df]">
                {todaySchedule.medEntries.map((item) => (
                  <div key={item.key} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#112217]">
                        <span className="tabular-nums text-[#15803d] mr-2">{item.time}</span>
                        {item.med.name} {item.med.strength}
                      </p>
                      <p className="text-xs text-[#4b6353]">
                        {item.med.prescribedDose} · {copy.foodTiming[item.med.foodTiming]}
                        {item.med.instructions ? ` · ${item.med.instructions}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-xs font-medium mr-1.5 capitalize ${
                          item.status === 'taken'
                            ? 'text-[#15803d]'
                            : item.status === 'pending' || item.status === 'missed'
                              ? 'text-red-700'
                              : item.status === 'delayed'
                                ? 'text-amber-700'
                                : 'text-[#4b6353]'
                        }`}
                      >
                        {item.status === 'pending' ? 'Missed alert' : item.status === 'delayed' ? 'Snoozed' : item.status.replace('_', ' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => logMed(item.med, item.time, 'taken')}
                        className="min-h-[38px] px-3 rounded-lg bg-[#15803d] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Taken
                      </button>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setSnoozePickerKey(snoozePickerKey === item.key ? null : item.key)}
                          className="min-h-[38px] px-3 rounded-lg border border-[#dce6df] text-xs font-medium text-[#112217] cursor-pointer"
                        >
                          Snooze
                        </button>
                        {snoozePickerKey === item.key && (
                          <div className="absolute right-0 mt-1 z-20 flex gap-1 p-1.5 bg-white border border-[#dce6df] rounded-xl">
                            {[5, 10, 15].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => logMed(item.med, item.time, 'delayed', m)}
                                className="min-h-[32px] px-2.5 rounded-lg bg-[#f0fdf4] text-[#15803d] text-xs font-semibold cursor-pointer"
                              >
                                {m}m
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => logMed(item.med, item.time, 'missed')}
                        className="min-h-[38px] px-3 rounded-lg border border-amber-300 bg-amber-50 text-xs font-medium text-amber-900 cursor-pointer"
                      >
                        Missed
                      </button>
                      <button
                        type="button"
                        onClick={() => logMed(item.med, item.time, 'skipped_instructed')}
                        className="min-h-[38px] px-3 rounded-lg border border-[#dce6df] text-xs font-medium text-[#4b6353] cursor-pointer"
                      >
                        Skip
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Today's Diet Schedule */}
          <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#dce6df] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Utensils className="w-4 h-4 text-[#15803d]" />
                <h2 className="text-base font-semibold text-[#0e3a20]">Today’s Diet & Meal Schedule</h2>
              </div>
              <button
                type="button"
                onClick={() => setTab('diet')}
                className="text-xs font-semibold text-[#15803d] cursor-pointer"
              >
                Edit Meals & Water
              </button>
            </div>
            <div className="divide-y divide-[#dce6df]">
              {todaySchedule.dietEntries.map((item) => (
                <div key={item.key} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#112217]">
                      <span className="tabular-nums text-[#15803d] mr-2">{item.time}</span>
                      {MEAL_LABELS[notifLang]?.[item.rem.mealType] || item.rem.label}
                    </p>
                    <p className="text-xs text-[#4b6353] mt-0.5">{item.rem.recommendedFood}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-xs font-medium mr-1.5 capitalize ${
                        item.status === 'completed'
                          ? 'text-[#15803d]'
                          : item.status === 'pending' || item.status === 'missed'
                            ? 'text-red-700'
                            : item.status === 'snoozed'
                              ? 'text-amber-700'
                              : 'text-[#4b6353]'
                      }`}
                    >
                      {item.status === 'pending' ? 'Pending' : item.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => logDiet(item.rem, 'completed')}
                      className="min-h-[38px] px-3 rounded-lg bg-[#15803d] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Completed
                    </button>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSnoozePickerKey(snoozePickerKey === item.key ? null : item.key)}
                        className="min-h-[38px] px-3 rounded-lg border border-[#dce6df] text-xs font-medium text-[#112217] cursor-pointer"
                      >
                        Snooze
                      </button>
                      {snoozePickerKey === item.key && (
                        <div className="absolute right-0 mt-1 z-20 flex gap-1 p-1.5 bg-white border border-[#dce6df] rounded-xl">
                          {[5, 10, 15].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => logDiet(item.rem, 'snoozed', m)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#f0fdf4] text-[#15803d] text-xs font-semibold cursor-pointer"
                            >
                              {m}m
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => logDiet(item.rem, 'skipped')}
                      className="min-h-[38px] px-3 rounded-lg border border-[#dce6df] text-xs font-medium text-[#4b6353] cursor-pointer"
                    >
                      Skip
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Quick Water Strip */}
          {data.waterConfig.enabled && (
            <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Droplets className="w-4 h-4 text-[#15803d]" />
                  <h2 className="text-base font-semibold text-[#0e3a20]">Water Hydration Reminders</h2>
                </div>
                <span className="text-xs text-[#4b6353] tabular-nums">
                  {todaySchedule.waterDone} / {data.waterConfig.dailyGoalGlasses} glasses · every {data.waterConfig.intervalMinutes} min
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {todaySchedule.waterEntries.map((w) => (
                  <button
                    key={w.key}
                    type="button"
                    onClick={() => logWater(w.time, w.status === 'completed' ? 'skipped' : 'completed')}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium tabular-nums inline-flex items-center gap-1.5 cursor-pointer ${
                      w.status === 'completed'
                        ? 'bg-[#15803d] text-white border-[#15803d]'
                        : w.status === 'due'
                          ? 'bg-[#f0fdf4] text-[#15803d] border-[#15803d]'
                          : 'bg-[#f6faf7] text-[#4b6353] border-[#dce6df]'
                    }`}
                  >
                    <Droplets className="w-3.5 h-3.5" />
                    <span>{w.time}</span>
                    {w.status === 'completed' && <Check className="w-3 h-3" />}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ---------- TAB 2: MEDICINE SCHEDULES ---------- */}
      {tab === 'medicines' && (
        <div className="space-y-5">
          <form onSubmit={saveMedicineReminder} className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#dce6df]">
              <h2 className="text-base font-semibold text-[#0e3a20]">
                {editingMedId ? 'Edit Medicine Reminder' : 'Add Medicine Reminder'}
              </h2>
              {editingMedId && (
                <button
                  type="button"
                  onClick={resetMedForm}
                  className="text-xs font-medium text-[#4b6353] inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Medicine Name *</label>
                <input required value={medName} onChange={(e) => setMedName(e.target.value)} placeholder="e.g., Metformin" className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Medicine Type</label>
                <select value={medType} onChange={(e) => setMedType(e.target.value as MedicineFormType)} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm">
                  {MED_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Strength / Dosage</label>
                <div className="grid grid-cols-2 gap-2">
                  <input value={medStrength} onChange={(e) => setMedStrength(e.target.value)} placeholder="500 mg" className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
                  <input required value={medDose} onChange={(e) => setMedDose(e.target.value)} placeholder="1 tablet" className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Food Timing</label>
                <select value={foodTiming} onChange={(e) => setFoodTiming(e.target.value as typeof foodTiming)} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm">
                  <option value="before_food">Before food</option>
                  <option value="after_food">After food</option>
                  <option value="with_food">With food</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Start Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">End Date (optional)</label>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Prescribing Doctor</label>
                <input value={doctor} onChange={(e) => setDoctor(e.target.value)} placeholder="Dr. name" className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#4b6353] mb-1">Doctor’s Instructions</label>
                <input value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g., Swallow with full glass of water" className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
              </div>
            </div>

            {/* Frequency presets + time pickers */}
            <div className="space-y-3 pt-1">
              <p className="text-xs text-[#4b6353]">Frequency & Reminder Times</p>
              <div className="flex flex-wrap gap-2">
                {(['once', 'twice', 'thrice', 'four', 'custom'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-medium cursor-pointer ${
                      freqPreset === p
                        ? 'bg-[#15803d] text-white border-[#15803d]'
                        : 'bg-white text-[#112217] border-[#dce6df]'
                    }`}
                  >
                    {p === 'custom' ? 'Custom' : PRESET_TIMES[p].label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {reminderTimes.map((time, idx) => (
                  <div key={idx} className="inline-flex items-center gap-1 rounded-xl border border-[#dce6df] bg-[#f6faf7] px-2 py-1">
                    <input
                      type="time"
                      value={time}
                      onChange={(e) => {
                        const next = [...reminderTimes];
                        next[idx] = e.target.value;
                        setReminderTimes(next);
                        setFreqPreset('custom');
                      }}
                      className="min-h-[36px] bg-transparent text-sm tabular-nums outline-none"
                    />
                    {reminderTimes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setReminderTimes((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-[#4b6353] hover:text-red-700 cursor-pointer"
                        aria-label="Remove time"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setReminderTimes((prev) => [...prev, '12:00']);
                    setFreqPreset('custom');
                  }}
                  className="min-h-[42px] px-3 rounded-xl border border-dashed border-[#15803d]/50 text-xs font-medium text-[#15803d] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Time
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingMed}
                className="min-h-[44px] px-6 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer"
              >
                {savingMed ? 'Saving...' : editingMedId ? 'Update Schedule' : 'Save Medicine Reminder'}
              </button>
            </div>
          </form>

          {/* Saved medicine schedules */}
          <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#dce6df]">
              <h2 className="text-base font-semibold text-[#0e3a20]">Saved Medicine Reminders ({data.medicines.length})</h2>
            </div>
            {data.medicines.length === 0 ? (
              <p className="p-5 text-sm text-[#4b6353]">No medicine reminders saved yet.</p>
            ) : (
              <div className="divide-y divide-[#dce6df]">
                {data.medicines.map((med) => (
                  <div key={med.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#112217]">
                        {med.name} {med.strength}
                        {med.discontinued ? (
                          <span className="ml-2 text-xs font-medium text-red-700">· Discontinued</span>
                        ) : med.paused ? (
                          <span className="ml-2 text-xs font-medium text-amber-700">· Paused</span>
                        ) : med.enabled === false ? (
                          <span className="ml-2 text-xs font-medium text-[#4b6353]">· Alert Off</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-[#4b6353] tabular-nums">
                        {(med.medicineType || 'tablet')} · {med.prescribedDose} · {copy.foodTiming[med.foodTiming]} · Times: {(med.reminderTimes || ['08:00']).join(', ')}
                      </p>
                      <p className="text-xs text-[#4b6353] tabular-nums">
                        {med.startDate || 'Active'}{med.endDate ? ` to ${med.endDate}` : ' · Ongoing'}
                        {med.prescribingDoctor ? ` · Dr. ${med.prescribingDoctor}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => patchMedicine(med.id, { enabled: med.enabled === false }, med.enabled === false ? 'Reminder turned on.' : 'Reminder turned off.')}
                        className="min-h-[36px] px-3 rounded-lg border border-[#dce6df] text-xs font-medium cursor-pointer"
                      >
                        {med.enabled === false ? 'Enable' : 'Mute'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditMed(med)}
                        className="min-h-[36px] px-3 rounded-lg border border-[#dce6df] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      {!med.discontinued && (
                        <button
                          type="button"
                          onClick={() => patchMedicine(med.id, { paused: !med.paused }, med.paused ? 'Reminder resumed.' : 'Reminder paused.')}
                          className="min-h-[36px] px-3 rounded-lg border border-[#dce6df] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          {med.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                          {med.paused ? 'Resume' : 'Pause'}
                        </button>
                      )}
                      {!med.discontinued && (
                        <button
                          type="button"
                          onClick={() => patchMedicine(med.id, { discontinued: true }, 'Medicine marked discontinued.')}
                          className="min-h-[36px] px-3 rounded-lg border border-amber-200 text-xs font-medium text-amber-800 cursor-pointer"
                        >
                          Discontinue
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteMedicine(med.id)}
                        className="min-h-[36px] px-3 rounded-lg border border-red-200 text-xs font-medium text-red-700 inline-flex items-center gap-1 cursor-pointer"
                        aria-label="Delete medicine reminder"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Medicine Daily History Report */}
          {reportData && (
            <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#0e3a20]">Medicine Completion Report</h2>
                <div className="flex gap-1 p-1 bg-[#e8f2ec] rounded-lg">
                  {(['weekly', 'monthly'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReportRange(r)}
                      className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${reportRange === r ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353]'}`}
                    >
                      {r === 'weekly' ? '7 Days' : '30 Days'}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-[#4b6353] tabular-nums">
                Taken {reportData.summary.totalMedTaken} of {reportData.summary.totalMedExpected} scheduled doses in the last {reportRange === 'weekly' ? '7' : '30'} days.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-[#dce6df] text-[#4b6353]">
                    <tr>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Taken</th>
                      <th className="py-2 pr-3">Scheduled</th>
                      <th className="py-2 pr-3">Missed</th>
                      <th className="py-2">Adherence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dce6df] tabular-nums">
                    {reportData.daily.slice(-10).reverse().map((d) => (
                      <tr key={d.date}>
                        <td className="py-2 pr-3 font-medium text-[#112217]">{d.date}</td>
                        <td className="py-2 pr-3 text-[#15803d]">{d.medTaken}</td>
                        <td className="py-2 pr-3">{d.medExpected}</td>
                        <td className="py-2 pr-3 text-red-700">{d.medMissed}</td>
                        <td className="py-2">{d.medAdherence === null ? '—' : `${d.medAdherence}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ---------- TAB 3: DIET & WATER REMINDERS ---------- */}
      {tab === 'diet' && (
        <div className="space-y-5">
          <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#dce6df] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#0e3a20]">Daily Meal & Nutrition Reminders</h2>
                <p className="text-xs text-[#4b6353]">Set custom times and recommended food for every meal slot.</p>
              </div>
              <button
                type="button"
                onClick={syncFromDietPlan}
                disabled={syncingPlan}
                className="min-h-[40px] px-4 rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 text-xs font-semibold text-[#15803d] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingPlan ? 'animate-spin' : ''}`} />
                <span>Sync from Latest AI Diet Plan</span>
              </button>
            </div>
            <div className="divide-y divide-[#dce6df]">
              {data.dietReminders.map((rem) => (
                <DietReminderRow
                  key={rem.id}
                  reminder={rem}
                  label={MEAL_LABELS[notifLang]?.[rem.mealType] || rem.label}
                  onSave={(body) => updateDietReminder(rem.id, body, `${rem.label} reminder updated.`)}
                />
              ))}
            </div>
          </section>

          {/* Water Drinking Reminders */}
          <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets className="w-5 h-5 text-[#15803d]" />
                <div>
                  <h2 className="text-base font-semibold text-[#0e3a20]">Water Drinking Interval Reminders</h2>
                  <p className="text-xs text-[#4b6353]">Automatically generates hydration alerts throughout your active day.</p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-[#0e3a20] cursor-pointer">
                <input
                  type="checkbox"
                  checked={waterDraft.enabled}
                  onChange={(e) => setWaterDraft({ ...waterDraft, enabled: e.target.checked })}
                  className="accent-[#15803d] w-4 h-4"
                />
                <span>Enabled</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Interval</label>
                <select
                  value={waterDraft.intervalMinutes}
                  onChange={(e) => setWaterDraft({ ...waterDraft, intervalMinutes: Number(e.target.value) })}
                  className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                >
                  {[30, 45, 60, 90, 120, 150, 180].map((m) => (
                    <option key={m} value={m}>Every {m} min</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Start Time</label>
                <input type="time" value={waterDraft.startTime} onChange={(e) => setWaterDraft({ ...waterDraft, startTime: e.target.value })} className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">End Time</label>
                <input type="time" value={waterDraft.endTime} onChange={(e) => setWaterDraft({ ...waterDraft, endTime: e.target.value })} className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Daily Goal (glasses)</label>
                <input type="number" min={1} max={24} value={waterDraft.dailyGoalGlasses} onChange={(e) => setWaterDraft({ ...waterDraft, dailyGoalGlasses: Number(e.target.value) })} className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="block text-xs text-[#4b6353] mb-1">Glass Size (ml)</label>
                <input type="number" min={100} max={1000} step={50} value={waterDraft.glassMl} onChange={(e) => setWaterDraft({ ...waterDraft, glassMl: Number(e.target.value) })} className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#4b6353] tabular-nums">
                Scheduled slots: {generateWaterSlots(waterDraft).join(' · ') || 'None'}
              </p>
              <button
                type="button"
                onClick={saveWaterConfig}
                className="min-h-[42px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer"
              >
                Save Water Schedule
              </button>
            </div>
          </section>

          {/* Weekly & Monthly Diet Adherence Reports */}
          {reportData && (
            <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#0e3a20]">Diet & Hydration Adherence Report</h2>
                  <p className="text-xs text-[#4b6353] tabular-nums">
                    Completed {reportData.summary.totalDietCompleted}/{reportData.summary.totalDietExpected} meals · {reportData.summary.totalWaterGlasses} glasses logged
                  </p>
                </div>
                <div className="flex gap-1 p-1 bg-[#e8f2ec] rounded-lg">
                  {(['weekly', 'monthly'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReportRange(r)}
                      className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${reportRange === r ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353]'}`}
                    >
                      {r === 'weekly' ? 'Weekly (7d)' : 'Monthly (30d)'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={reportData.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8f2ec" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#4b6353' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#4b6353' }} unit="%" />
                    <Tooltip />
                    <Bar dataKey="dietAdherence" name="Diet %" fill="#15803d" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ---------- TAB 4: NOTIFICATION SETTINGS ---------- */}
      {tab === 'settings' && (
        <div className="space-y-5">
          <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#0e3a20]">Device Notification Permission</h2>
                <p className="text-xs text-[#4b6353]">
                  Current browser status: <span className="font-semibold text-[#112217] capitalize">{notifPerm}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={requestPerm}
                className="min-h-[42px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer"
              >
                {notifPerm === 'granted' ? 'Permission Granted' : 'Enable Notification Permission'}
              </button>
            </div>
            <p className="text-xs text-[#0e3a20] bg-[#f0fdf4] rounded-xl p-3 border border-[#15803d]/20">
              {notifReport.guidance}
            </p>
            <p className="text-xs text-[#4b6353] bg-[#f6faf7] rounded-xl p-3 border border-[#dce6df]">
              Reminders save both to Svayu’s backend database and locally on your device so offline disconnections are queued and synced automatically. When installed as an Android PWA, Service Worker notifications show interactive Taken / Completed / Snooze / Skip buttons. For OS-reboot-proof native Android exact alarms, wrap this build inside an Android Studio or Capacitor shell.
              {secStatus && (
                <span className="block mt-1.5 font-medium text-[#0e3a20]">
                  Server encryption: {secStatus.encryptionConfigured ? 'Active' : 'Preview mode'}.
                </span>
              )}
            </p>
          </section>

          <ClosedAppReminders permission={notifPerm} onMessage={flash} onError={setError} />

          <section className="rounded-2xl bg-white border border-[#dce6df] divide-y divide-[#dce6df]">
            {([
              {
                channel: 'medicine' as const,
                title: 'Medicine Channel',
                desc: 'Prescribed dose alerts, snoozes, and missed-dose follow-ups',
                enabledKey: 'medicineChannelEnabled' as const,
                soundKey: 'medicineSound' as const,
              },
              {
                channel: 'diet' as const,
                title: 'Diet & Meal Channel',
                desc: 'Early water, breakfast, snacks, lunch, dinner, and bedtime cues',
                enabledKey: 'dietChannelEnabled' as const,
                soundKey: 'dietSound' as const,
              },
              {
                channel: 'water' as const,
                title: 'Water Channel',
                desc: 'Periodic hydration nudges across your active hours',
                enabledKey: 'waterChannelEnabled' as const,
                soundKey: 'waterSound' as const,
              },
            ]).map((ch) => (
              <div key={ch.channel} className="p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-[200px]">
                  <label className="inline-flex items-center gap-2 font-semibold text-sm text-[#0e3a20] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prefsDraft[ch.enabledKey]}
                      onChange={(e) => savePrefs({ [ch.enabledKey]: e.target.checked })}
                      className="accent-[#15803d] w-4 h-4"
                    />
                    <span>{ch.title}</span>
                  </label>
                  <p className="text-xs text-[#4b6353] mt-0.5 pl-6">{ch.desc}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={prefsDraft[ch.soundKey]}
                    onChange={(e) => savePrefs({ [ch.soundKey]: e.target.value as NotificationSound })}
                    className="min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-xs"
                  >
                    <option value="bell">Bell</option>
                    <option value="chime">Chime</option>
                    <option value="gentle">Gentle</option>
                    <option value="drop">Water Drop</option>
                    <option value="silent">Silent</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => playChannelSound(prefsDraft[ch.soundKey])}
                    className="min-h-[40px] px-3 rounded-xl border border-[#dce6df] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Sound
                  </button>
                  <button
                    type="button"
                    onClick={() => sendChannelTest(ch.channel)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 text-xs font-semibold text-[#15803d] cursor-pointer"
                  >
                    Send Test Alert
                  </button>
                </div>
              </div>
            ))}
          </section>

          <section className="rounded-2xl bg-white border border-[#dce6df] p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">Notification Language</label>
              <select
                value={prefsDraft.language}
                onChange={(e) => savePrefs({ language: e.target.value as Language })}
                className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              >
                <option value="en">English</option>
                <option value="gu">ગુજરાતી (Gujarati)</option>
                <option value="hi">हिन्दी (Hindi)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">Timezone</label>
              <select
                value={prefsDraft.timezone}
                onChange={(e) => savePrefs({ timezone: e.target.value })}
                className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              >
                {COMMON_TIMEZONES.map((z) => (
                  <option key={z} value={z}>{z}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">Default Snooze</label>
              <select
                value={prefsDraft.defaultSnoozeMinutes}
                onChange={(e) => savePrefs({ defaultSnoozeMinutes: Number(e.target.value) as 5 | 10 | 15 })}
                className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              >
                <option value={5}>5 minutes</option>
                <option value={10}>10 minutes</option>
                <option value={15}>15 minutes</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#4b6353] mb-1">Missed Alert After</label>
              <select
                value={prefsDraft.missedAlertAfterMinutes}
                onChange={(e) => savePrefs({ missedAlertAfterMinutes: Number(e.target.value) })}
                className="w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-[#112217] cursor-pointer sm:col-span-2">
              <input
                type="checkbox"
                checked={prefsDraft.vibrationEnabled}
                onChange={(e) => savePrefs({ vibrationEnabled: e.target.checked })}
                className="accent-[#15803d] w-4 h-4"
              />
              <span>Enable vibration patterns for reminders</span>
            </label>
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-sm text-[#112217] cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefsDraft.voiceEnabled !== false}
                  onChange={(e) => savePrefs({ voiceEnabled: e.target.checked })}
                  className="accent-[#15803d] w-4 h-4"
                />
                <span>Speak voice reminders (Gujarati / Hindi / English)</span>
              </label>
              <button
                type="button"
                onClick={testVoiceReminder}
                className="min-h-[38px] px-3.5 rounded-xl border border-[#15803d]/30 bg-[#f0fdf4] text-xs font-semibold text-[#15803d] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" /> Test Voice
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function DietReminderRow({
  reminder,
  label,
  onSave,
}: {
  reminder: DietReminderSchedule;
  label: string;
  onSave: (body: Partial<DietReminderSchedule>) => void;
}) {
  const [time, setTime] = useState(reminder.time);
  const [food, setFood] = useState(reminder.recommendedFood);

  useEffect(() => {
    setTime(reminder.time);
    setFood(reminder.recommendedFood);
  }, [reminder.time, reminder.recommendedFood]);

  const dirty = time !== reminder.time || food !== reminder.recommendedFood;

  return (
    <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
      <div className="lg:col-span-3 flex items-center gap-2.5">
        <input
          type="checkbox"
          checked={reminder.enabled}
          onChange={(e) => onSave({ enabled: e.target.checked })}
          className="accent-[#15803d] w-4 h-4 shrink-0"
          aria-label={`Enable ${label}`}
        />
        <span className="text-sm font-semibold text-[#112217]">{label}</span>
      </div>
      <div className="lg:col-span-2">
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="w-full min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-2.5 text-sm tabular-nums"
        />
      </div>
      <div className="lg:col-span-5">
        <input
          type="text"
          value={food}
          onChange={(e) => setFood(e.target.value)}
          placeholder="Recommended food shown in notification..."
          className="w-full min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-xs"
        />
      </div>
      <div className="lg:col-span-2 flex justify-end">
        <button
          type="button"
          onClick={() => onSave({ time, recommendedFood: food })}
          disabled={!dirty}
          className="min-h-[38px] px-4 rounded-xl bg-[#15803d] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
}
