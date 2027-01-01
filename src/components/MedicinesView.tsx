import {
  AlertTriangle,
  Bell,
  BellOff,
  BookOpen,
  Camera,
  Check,
  Clock,
  Edit3,
  Loader2,
  Pause,
  Pill,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AI_TEXT } from '../lib/aiText';
import { apiFetch, fileToBase64 } from '../lib/api';
import { FAMILY_I18N } from '../lib/familyI18n';
import { T, STATUS_TEXT } from '../lib/i18n';
import {
  clearFiredKeysForItem,
  diagnoseNotificationPermission,
  getNowInTimezone,
  NOTIF_TEXT,
  requestNotificationPermissionDetailed,
  speakReminderVoice,
  timeToMinutes,
} from '../lib/notifications';
import { showLocalNotification } from '../lib/speech';
import type {
  FamilyOverviewPayload,
  FrequencyPreset,
  KnowledgeSource,
  Language,
  LibraryEntry,
  MedicationLog,
  MedicineFormType,
  MedicineItem,
  MedicineReference,
} from '../types';
import { SavedPrescriptions } from './SavedPrescriptions';
import { FamilyView } from './FamilyView';
import { SourceList } from './SourceList';

const PRESET_TIMES: Record<Exclude<FrequencyPreset, 'custom'>, string[]> = {
  once: ['08:00'],
  twice: ['08:00', '20:00'],
  thrice: ['08:00', '14:00', '20:00'],
  four: ['08:00', '12:00', '16:00', '20:00'],
};

const MED_TYPES: Array<{ value: MedicineFormType; label: Record<Language, string> }> = [
  { value: 'tablet', label: { en: 'Tablet', gu: 'ગોળી', hi: 'गोली' } },
  { value: 'capsule', label: { en: 'Capsule', gu: 'કેપ્સ્યુલ', hi: 'कैप्सूल' } },
  { value: 'syrup', label: { en: 'Syrup', gu: 'સિરપ', hi: 'सिरप' } },
  { value: 'drops', label: { en: 'Drops', gu: 'ટીપાં', hi: 'ड्रॉप्स' } },
  { value: 'injection', label: { en: 'Injection', gu: 'ઇન્જેક્શન', hi: 'इंजेक्शन' } },
  { value: 'inhaler', label: { en: 'Inhaler', gu: 'ઇન્હેલર', hi: 'इनहेलर' } },
  { value: 'powder', label: { en: 'Powder', gu: 'પાવડર', hi: 'पाउडर' } },
  { value: 'ointment', label: { en: 'Ointment', gu: 'મલમ', hi: 'मलहम' } },
  { value: 'other', label: { en: 'Other', gu: 'અન્ય', hi: 'अन्य' } },
];

const UI_COPY: Record<
  Language,
  {
    familyTab: string;
    smartRemindersBtn: string;
    enableAlerts: string;
    alertsActive: string;
    voiceTest: string;
    todayRoutine: string;
    savedList: string;
    familyOverviewTitle: string;
    familyOverviewSub: string;
    openFamilyBtn: string;
    addFamilyBtn: string;
    snooze: string;
    skip: string;
    edit: string;
    pause: string;
    resume: string;
    discontinue: string;
    remove: string;
    cancelEdit: string;
    updateMed: string;
    saveMed: string;
    pending: string;
    paused: string;
    discontinued: string;
    upcoming: string;
    dueNow: string;
    freqOnce: string;
    freqTwice: string;
    freqThrice: string;
    freqFour: string;
    freqCustom: string;
    medType: string;
    startDate: string;
    endDate: string;
    addTime: string;
    aiSafety: string;
    connectedMembers: string;
    membersCount: (n: number) => string;
    noFamilyYet: string;
  }
> = {
  en: {
    familyTab: 'Family Reminders',
    smartRemindersBtn: 'Diet & Water Alerts',
    enableAlerts: 'Enable Alerts',
    alertsActive: 'Alerts Active',
    voiceTest: 'Voice Test',
    todayRoutine: 'Today’s Medicine Routine',
    savedList: 'All Saved Medicines',
    familyOverviewTitle: 'Family Medicine Reminders',
    familyOverviewSub:
      'Add family members with OTP verification so each member receives alerts directly on their own mobile phone.',
    openFamilyBtn: 'Manage Family Reminders',
    addFamilyBtn: 'Add Family Member',
    snooze: 'Snooze',
    skip: 'Skip',
    edit: 'Edit',
    pause: 'Pause',
    resume: 'Resume',
    discontinue: 'Discontinue',
    remove: 'Delete',
    cancelEdit: 'Cancel Edit',
    updateMed: 'Update Reminder',
    saveMed: 'Save Reminder',
    pending: 'Pending',
    paused: 'Paused',
    discontinued: 'Discontinued',
    upcoming: 'Upcoming',
    dueNow: 'Due now',
    freqOnce: 'Once daily',
    freqTwice: 'Twice daily',
    freqThrice: '3 times daily',
    freqFour: '4 times daily',
    freqCustom: 'Custom times',
    medType: 'Medicine Type',
    startDate: 'Start Date',
    endDate: 'End Date (optional)',
    addTime: 'Add Time',
    aiSafety: 'Safety rule: AI never changes prescribed doses. Always follow your doctor’s prescription.',
    connectedMembers: 'Family Connected',
    membersCount: (n) => `${n} member(s) connected`,
    noFamilyYet: 'No family members added yet. Add parents or family members with OTP to alert them on their own phones.',
  },
  gu: {
    familyTab: 'પરિવાર રિમાઇન્ડર',
    smartRemindersBtn: 'ભોજન અને પાણી એલર્ટ',
    enableAlerts: 'એલર્ટ ચાલુ કરો',
    alertsActive: 'એલર્ટ ચાલુ છે',
    voiceTest: 'અવાજ ટેસ્ટ',
    todayRoutine: 'આજનું દવા સમયપત્રક',
    savedList: 'બધી સાચવેલી દવાઓ',
    familyOverviewTitle: 'પરિવાર દવા રિમાઇન્ડર',
    familyOverviewSub:
      'OTP ચકાસણી સાથે પરિવારના સભ્યોને ઉમેરો જેથી દરેક સભ્યને તેમના પોતાના ફોન પર સીધું રિમાઇન્ડર મળે.',
    openFamilyBtn: 'પરિવાર રિમાઇન્ડર ખોલો',
    addFamilyBtn: 'સભ્ય ઉમેરો',
    snooze: 'પછી',
    skip: 'છોડો',
    edit: 'ફેરફાર',
    pause: 'થોભો',
    resume: 'ફરી ચાલુ',
    discontinue: 'બંધ કરો',
    remove: 'કાઢી નાખો',
    cancelEdit: 'ફેરફાર રદ કરો',
    updateMed: 'રિમાઇન્ડર અપડેટ કરો',
    saveMed: 'રિમાઇન્ડર સાચવો',
    pending: 'બાકી',
    paused: 'થોભેલ',
    discontinued: 'બંધ કરેલ',
    upcoming: 'આવનાર',
    dueNow: 'સમય થયો',
    freqOnce: 'દિવસમાં 1 વાર',
    freqTwice: 'દિવસમાં 2 વાર',
    freqThrice: 'દિવસમાં 3 વાર',
    freqFour: 'દિવસમાં 4 વાર',
    freqCustom: 'કસ્ટમ સમય',
    medType: 'દવાનો પ્રકાર',
    startDate: 'શરૂ તારીખ',
    endDate: 'છેલ્લી તારીખ (મરજિયાત)',
    addTime: 'સમય ઉમેરો',
    aiSafety: 'સુરક્ષા નિયમ: AI ક્યારેય ડૉક્ટરે લખેલો ડોઝ બદલતું નથી. હંમેશા ડૉક્ટરની સલાહ લો.',
    connectedMembers: 'જોડાયેલા સભ્યો',
    membersCount: (n) => `${n} સભ્ય(ઓ) જોડાયેલા`,
    noFamilyYet: 'હજુ કોઈ સભ્ય ઉમેરેલા નથી. માતા-પિતા અથવા પરિવારના સભ્યોને OTP થી જોડો.',
  },
  hi: {
    familyTab: 'परिवार रिमाइंडर',
    smartRemindersBtn: 'डाइट व पानी अलर्ट',
    enableAlerts: 'अलर्ट चालू करें',
    alertsActive: 'अलर्ट सक्रिय',
    voiceTest: 'आवाज़ टेस्ट',
    todayRoutine: 'आज का दवा रूटीन',
    savedList: 'सभी सहेजी गई दवाएं',
    familyOverviewTitle: 'परिवार दवा रिमाइंडर',
    familyOverviewSub:
      'OTP सत्यापन के साथ परिवार के सदस्यों को जोड़ें ताकि हर सदस्य को उसके अपने फ़ोन पर अलर्ट मिले।',
    openFamilyBtn: 'परिवार रिमाइंडर खोलें',
    addFamilyBtn: 'सदस्य जोड़ें',
    snooze: 'बाद में',
    skip: 'छोड़ें',
    edit: 'बदलें',
    pause: 'रोकें',
    resume: 'फिर शुरू',
    discontinue: 'बंद करें',
    remove: 'हटाएं',
    cancelEdit: 'रद्द करें',
    updateMed: 'रिमाइंडर अपडेट करें',
    saveMed: 'रिमाइंडर सेव करें',
    pending: 'बाकी',
    paused: 'रुकी हुई',
    discontinued: 'बंद की गई',
    upcoming: 'आने वाली',
    dueNow: 'अभी समय है',
    freqOnce: 'दिन में 1 बार',
    freqTwice: 'दिन में 2 बार',
    freqThrice: 'दिन में 3 बार',
    freqFour: 'दिन में 4 बार',
    freqCustom: 'कस्टम समय',
    medType: 'दवा का प्रकार',
    startDate: 'शुरुआत की तारीख',
    endDate: 'समाप्ति तारीख (वैकल्पिक)',
    addTime: 'समय जोड़ें',
    aiSafety: 'सुरक्षा नियम: AI कभी भी डॉक्टर द्वारा लिखी खुराक नहीं बदलता। हमेशा डॉक्टर के अनुसार लें।',
    connectedMembers: 'जुड़े सदस्य',
    membersCount: (n) => `${n} सदस्य जुड़े हैं`,
    noFamilyYet: 'अभी कोई सदस्य जुड़ा नहीं है। माता-पिता या परिवार को OTP से जोड़ें।',
  },
};

function slotFromTime(hhmm: string): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = Number((hhmm || '08:00').split(':')[0]);
  if (h >= 4 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'night';
}

export function MedicinesView({
  language,
  timezone = 'Asia/Kolkata',
  medicines,
  logs,
  onRefresh,
  onOpenReminders,
}: {
  language: Language;
  timezone?: string;
  medicines: MedicineItem[];
  logs: MedicationLog[];
  onRefresh: () => void;
  onOpenReminders?: () => void;
}) {
  const t = T[language];
  const aiText = AI_TEXT[language].medicine;
  const u = UI_COPY[language];
  const famT = FAMILY_I18N[language];
  const notifCopy = NOTIF_TEXT[language];
  const now = getNowInTimezone(timezone);

  const [tab, setTab] = useState<'schedule' | 'family' | 'add' | 'library'>('schedule');
  const [refList, setRefList] = useState<MedicineReference[]>([]);
  const [refQuery, setRefQuery] = useState('');
  const [refSystem, setRefSystem] = useState('all');
  const [notifReport, setNotifReport] = useState(() => diagnoseNotificationPermission());
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [snoozeOpenKey, setSnoozeOpenKey] = useState<string | null>(null);
  const [familyOverview, setFamilyOverview] = useState<FamilyOverviewPayload | null>(null);

  // Add / Edit form states
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [strength, setStrength] = useState('');
  const [medType, setMedType] = useState<MedicineFormType>('tablet');
  const [dose, setDose] = useState('');
  const [freqPreset, setFreqPreset] = useState<FrequencyPreset>('twice');
  const [reminderTimes, setReminderTimes] = useState<string[]>(['08:00', '20:00']);
  const [foodTiming, setFoodTiming] = useState<'before_food' | 'after_food' | 'with_food'>('after_food');
  const [startDate, setStartDate] = useState(() => getNowInTimezone(timezone).date);
  const [endDate, setEndDate] = useState('');
  const [doctor, setDoctor] = useState('');
  const [instructions, setInstructions] = useState('');
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);

  // Library AI lookup
  const [aiMedQuery, setAiMedQuery] = useState('');
  const [aiMedLoading, setAiMedLoading] = useState(false);
  const [aiMedResult, setAiMedResult] = useState<{
    name: string;
    genericName: string;
    system: string;
    evidenceLevel: string;
    drugClass: string;
    indications: string;
    contraindications: string;
    sideEffects: string;
    interactions: string;
    precautions: string;
    conditionNote: string;
    safetyDisclaimer: string;
    brandNames: string;
    storage: string;
    howToTake: string;
    allergyWarning: boolean;
    checked: LibraryEntry | null;
    sources: KnowledgeSource[];
  } | null>(null);

  const loadFamilySnapshot = useCallback(async () => {
    try {
      const res = await apiFetch<FamilyOverviewPayload>('/api/family/overview', {}, false, true);
      setFamilyOverview(res);
    } catch {
      // ignore if offline
    }
  }, []);

  useEffect(() => {
    loadFamilySnapshot();
  }, [loadFamilySnapshot, tab]);

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => apiFetch<{ medicines: MedicineReference[] }>(
      `/api/medicines/reference?q=${encodeURIComponent(refQuery)}&system=${refSystem}`,
      { signal: controller.signal },
    )
      .then((res) => current && setRefList(res.medicines))
      .catch((err) => current && err?.name !== 'AbortError' && setError(STATUS_TEXT[language].loadFailed)), 350);
    return () => {
      current = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [refQuery, refSystem, language]);

  const flash = (msg: string) => {
    setNotice(msg);
    setError('');
    window.setTimeout(() => setNotice(''), 3400);
  };

  // Build sorted today's personal routine items
  const todayRoutine = useMemo(() => {
    const items: Array<{
      key: string;
      med: MedicineItem;
      time: string;
      slot: 'morning' | 'afternoon' | 'evening' | 'night';
      status: 'taken' | 'missed' | 'skipped_instructed' | 'delayed' | 'pending' | 'due' | 'upcoming';
    }> = [];

    for (const med of medicines) {
      if (med.discontinued || med.paused || med.enabled === false) continue;
      if (med.startDate && now.date < med.startDate) continue;
      if (med.endDate && now.date > med.endDate) continue;

      const times =
        med.reminderTimes && med.reminderTimes.length > 0
          ? med.reminderTimes
          : med.slots.length > 0
            ? med.slots.map((s) =>
                s === 'morning' ? '08:00' : s === 'afternoon' ? '13:30' : s === 'evening' ? '18:00' : '21:30'
              )
            : ['08:00'];

      for (const hhmm of times) {
        const slot = slotFromTime(hhmm);
        const log = logs.find(
          (l) =>
            l.medicineId === med.id &&
            l.date === now.date &&
            (l.reminderTime ? l.reminderTime === hhmm : l.slot === slot)
        );
        const diff = now.minutes - timeToMinutes(hhmm);
        let status: (typeof items)[number]['status'] = 'upcoming';
        if (log) status = log.status;
        else if (diff >= 30) status = 'pending';
        else if (diff >= 0) status = 'due';
        items.push({ key: `${med.id}:${hhmm}`, med, time: hhmm, slot, status });
      }
    }

    return items.sort((a, b) => a.time.localeCompare(b.time));
  }, [medicines, logs, now.date, now.minutes]);

  const kpis = useMemo(() => {
    const taken = todayRoutine.filter((i) => i.status === 'taken').length;
    const missed = todayRoutine.filter((i) => i.status === 'missed').length;
    const pending = todayRoutine.filter((i) => i.status === 'pending' || i.status === 'due' || i.status === 'upcoming' || i.status === 'delayed').length;
    return { taken, missed, pending, familyCount: familyOverview?.members.length ?? 0 };
  }, [todayRoutine, familyOverview]);

  const resetForm = () => {
    setEditingMedId(null);
    setName('');
    setStrength('');
    setMedType('tablet');
    setDose('');
    setFreqPreset('twice');
    setReminderTimes(['08:00', '20:00']);
    setFoodTiming('after_food');
    setStartDate(getNowInTimezone(timezone).date);
    setEndDate('');
    setDoctor('');
    setInstructions('');
  };

  const startEdit = (med: MedicineItem) => {
    setEditingMedId(med.id);
    setName(med.name);
    setStrength(med.strength || '');
    setMedType(med.medicineType || 'tablet');
    setDose(med.prescribedDose);
    setFreqPreset(med.frequencyPreset || 'custom');
    setReminderTimes(med.reminderTimes && med.reminderTimes.length > 0 ? [...med.reminderTimes] : ['08:00']);
    setFoodTiming(med.foodTiming);
    setStartDate(med.startDate || getNowInTimezone(timezone).date);
    setEndDate(med.endDate || '');
    setDoctor(med.prescribingDoctor || '');
    setInstructions(med.instructions || '');
    setTab('add');
  };

  const applyPreset = (preset: FrequencyPreset) => {
    setFreqPreset(preset);
    if (preset !== 'custom') setReminderTimes([...PRESET_TIMES[preset]]);
  };

  const [scanCount, setScanCount] = useState(0);
  const handleScanRx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    setError('');
    try {
      const { base64, mimeType } = await fileToBase64(file);
      const res = await apiFetch<{
        doctorName: string;
        medicines: Array<{
          name: string;
          strength: string;
          prescribedDose: string;
          foodTiming: 'before_food' | 'after_food' | 'with_food';
          instructions: string;
        }>;
      }>('/api/ai/prescription-scan', {
        method: 'POST',
        body: JSON.stringify({ imageBase64: base64, mimeType, language }),
      });
      if (res.doctorName) setDoctor(res.doctorName);
      const first = res.medicines[0];
      if (first) {
        setName(first.name);
        setStrength(first.strength);
        setDose(first.prescribedDose); // Left empty when it could not be read, never guessed
        setFoodTiming(first.foodTiming || 'after_food');
        setInstructions(first.instructions || '');
      }
      setScanCount((n) => n + 1);
      setTab('add');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan prescription');
    } finally {
      setScanning(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTimes = Array.from(new Set(reminderTimes.filter(Boolean))).sort();
    if (!name.trim() || cleanTimes.length === 0) {
      setError('Enter medicine name and at least one reminder time.');
      return;
    }
    setSaving(true);
    setError('');
    const freqLabel =
      freqPreset === 'once'
        ? 'Once daily'
        : freqPreset === 'twice'
          ? 'Twice daily'
          : freqPreset === 'thrice'
            ? 'Three times daily'
            : freqPreset === 'four'
              ? 'Four times daily'
              : `Custom (${cleanTimes.length}x/day)`;
    const payload = {
      name: name.trim(),
      medicineType: medType,
      strength: strength.trim(),
      prescribedDose: dose.trim(),
      frequency: freqLabel,
      frequencyPreset: freqPreset,
      reminderTimes: cleanTimes,
      slots: Array.from(new Set(cleanTimes.map(slotFromTime))),
      foodTiming,
      startDate: startDate || getNowInTimezone(timezone).date,
      endDate,
      prescribingDoctor: doctor.trim(),
      instructions: instructions.trim(),
      enabled: true,
    };

    try {
      if (editingMedId) {
        await apiFetch(`/api/medicines/${editingMedId}`, { method: 'PUT', body: JSON.stringify(payload) });
        clearFiredKeysForItem(`medicine:${editingMedId}`);
        flash(`${name.trim()} updated at ${cleanTimes.join(', ')}.`);
      } else {
        await apiFetch('/api/medicines', { method: 'POST', body: JSON.stringify(payload) });
        flash(`${name.trim()} scheduled for ${cleanTimes.join(', ')}.`);
      }
      resetForm();
      setTab('schedule');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save medicine');
    } finally {
      setSaving(false);
    }
  };

  const logDose = async (
    med: MedicineItem,
    time: string,
    slot: 'morning' | 'afternoon' | 'evening' | 'night',
    status: 'taken' | 'missed' | 'skipped_instructed' | 'delayed',
    snoozeMinutes?: number
  ) => {
    try {
      await apiFetch('/api/medicines/log', {
        method: 'POST',
        body: JSON.stringify({
          medicineId: med.id,
          slot,
          reminderTime: time,
          date: now.date,
          status,
          snoozeMinutes,
        }),
      });
      setSnoozeOpenKey(null);
      flash(
        status === 'taken'
          ? `${med.name} (${time}) — ${t.medicines.taken}.`
          : status === 'delayed'
            ? `${med.name} — ${u.snooze} ${snoozeMinutes}m.`
            : `${med.name} (${time}) updated.`
      );
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update medicine log.');
    }
  };

  const patchMed = async (id: string, body: Record<string, unknown>, msg: string) => {
    try {
      await apiFetch(`/api/medicines/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      flash(msg);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update medicine.');
    }
  };

  const deleteMed = async (id: string) => {
    try {
      await apiFetch(`/api/medicines/${id}`, { method: 'DELETE' });
      if (editingMedId === id) resetForm();
      flash('Medicine reminder deleted.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete medicine.');
    }
  };

  const enableAlerts = async () => {
    setError('');
    const report = await requestNotificationPermissionDetailed();
    setNotifReport(report);
    if (report.permission === 'granted') {
      flash(report.guidance);
      showLocalNotification(
        notifCopy.medTitle('Svayu'),
        notifCopy.medBody('1 dose', notifCopy.foodTiming.after_food, now.hhmm, 'Medicine Alerts')
      );
    } else {
      setError(report.guidance);
    }
  };

  const testVoice = () => {
    setError('');
    const res = speakReminderVoice(
      notifCopy.medBody('1 tablet', notifCopy.foodTiming.after_food, now.hhmm, 'Medicine'),
      language
    );
    if (res.ok) {
      flash(u.voiceTest);
    } else {
      setError(res.error || 'Voice playback failed on this device.');
    }
  };

  const lookupMedicineAI = async (opts?: { imageBase64?: string; mimeType?: string }) => {
    if (!aiMedQuery.trim() && !opts?.imageBase64) return;
    setAiMedLoading(true);
    setError('');
    try {
      const res = await apiFetch<NonNullable<typeof aiMedResult>>('/api/ai/medicine-info', {
        method: 'POST',
        body: JSON.stringify({
          query: aiMedQuery.trim() || undefined,
          imageBase64: opts?.imageBase64,
          mimeType: opts?.mimeType,
          language,
        }),
      });
      setAiMedResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch AI medicine info');
    } finally {
      setAiMedLoading(false);
    }
  };

  const handleMedicinePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { base64, mimeType } = await fileToBase64(file);
      await lookupMedicineAI({ imageBase64: base64, mimeType });
    } catch {
      setError('Could not read medicine photo.');
    }
  };

  const statusText = (s: (typeof todayRoutine)[number]['status']) => {
    if (s === 'taken') return t.medicines.taken;
    if (s === 'missed') return t.medicines.missed;
    if (s === 'skipped_instructed') return u.skip;
    if (s === 'delayed') return u.snooze;
    if (s === 'due') return u.dueNow;
    if (s === 'pending') return u.pending;
    return u.upcoming;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0e3a20]">{t.medicines.title}</h1>
          <p className="mt-1 text-sm sm:text-base text-[#4b6353] max-w-2xl">{t.medicines.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={enableAlerts}
            className={`min-h-[46px] px-4 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
              notifReport.permission === 'granted'
                ? 'bg-[#f0fdf4] border-[#15803d]/30 text-[#15803d]'
                : 'bg-white border-[#dce6df] text-[#0e3a20] hover:bg-[#f0fdf4]'
            }`}
          >
            {notifReport.permission === 'granted' ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            <span>{notifReport.permission === 'granted' ? u.alertsActive : u.enableAlerts}</span>
          </button>
          <button
            type="button"
            onClick={testVoice}
            className="min-h-[46px] px-4 rounded-xl border border-[#dce6df] bg-white text-sm font-semibold text-[#15803d] inline-flex items-center gap-2 hover:bg-[#f0fdf4] cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>{u.voiceTest}</span>
          </button>
          {onOpenReminders && (
            <button
              type="button"
              onClick={onOpenReminders}
              className="min-h-[46px] px-4 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#166534] cursor-pointer"
            >
              <Clock className="w-4 h-4" />
              <span>{u.smartRemindersBtn}</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 px-4 py-3 text-sm font-medium text-[#0e3a20]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {/* Large Elderly-Friendly Segmented Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#e8f2ec] rounded-2xl w-fit">
        {([
          { id: 'schedule', label: t.medicines.reminders, icon: Clock },
          { id: 'family', label: u.familyTab, icon: Users },
          { id: 'add', label: editingMedId ? u.updateMed : t.medicines.addMed, icon: Plus },
          { id: 'library', label: t.medicines.referenceLib, icon: BookOpen },
        ] as const).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[48px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              tab === id ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353] hover:text-[#112217]'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ---------- TAB 1: DAILY REMINDERS + FAMILY SUMMARY ---------- */}
      {tab === 'schedule' && (
        <div className="space-y-6">
          {/* 4-Card Snapshot */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs font-medium text-[#4b6353]">{t.medicines.taken}</p>
              <p className="mt-1.5 text-3xl font-bold text-[#15803d] tabular-nums">{kpis.taken}</p>
            </div>
            <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs font-medium text-[#4b6353]">{u.pending}</p>
              <p className="mt-1.5 text-3xl font-bold text-[#0e3a20] tabular-nums">{kpis.pending}</p>
            </div>
            <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs font-medium text-[#4b6353]">{t.medicines.missed}</p>
              <p className="mt-1.5 text-3xl font-bold text-red-700 tabular-nums">{kpis.missed}</p>
            </div>
            <button
              type="button"
              onClick={() => setTab('family')}
              className="p-4 sm:p-5 rounded-2xl bg-white border border-[#dce6df] text-left hover:bg-[#f0fdf4] transition-colors cursor-pointer"
            >
              <p className="text-xs font-medium text-[#4b6353]">{u.connectedMembers}</p>
              <p className="mt-1.5 text-3xl font-bold text-[#15803d] tabular-nums">{kpis.familyCount}</p>
            </button>
          </div>

          {/* Notification permission guidance when not granted */}
          {notifReport.permission !== 'granted' && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
                <p className="leading-snug">{notifReport.guidance}</p>
              </div>
              <button
                type="button"
                onClick={enableAlerts}
                className="min-h-[44px] px-4 rounded-xl bg-amber-700 text-white text-xs sm:text-sm font-semibold cursor-pointer shrink-0"
              >
                {u.enableAlerts}
              </button>
            </div>
          )}

          {/* Today's Time-Sorted Personal Routine */}
          <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#dce6df] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Pill className="w-5 h-5 text-[#15803d]" />
                <h2 className="text-base sm:text-lg font-bold text-[#0e3a20]">{u.todayRoutine}</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setTab('add');
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 text-xs sm:text-sm font-semibold text-[#15803d] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.medicines.addMed}</span>
              </button>
            </div>

            {todayRoutine.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm sm:text-base text-[#4b6353]">{t.medicines.empty}</p>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setTab('add');
                  }}
                  className="min-h-[48px] px-6 rounded-xl bg-[#15803d] text-white text-sm font-bold cursor-pointer"
                >
                  {t.medicines.addMed}
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#dce6df]">
                {todayRoutine.map((item) => (
                  <div key={item.key} className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-base sm:text-lg font-bold text-[#0e3a20]">
                          <span className="tabular-nums text-[#15803d] mr-2.5">{item.time}</span>
                          {item.med.name} {item.med.strength}
                        </p>
                        <p className="text-sm text-[#4b6353]">
                          {item.med.prescribedDose} · {notifCopy.foodTiming[item.med.foodTiming]}
                          {item.med.prescribingDoctor ? ` · Dr. ${item.med.prescribingDoctor}` : ''}
                        </p>
                        {item.med.instructions && (
                          <p className="text-xs text-[#4b6353]">{item.med.instructions}</p>
                        )}
                      </div>
                      <span
                        className={`text-xs sm:text-sm font-bold shrink-0 ${
                          item.status === 'taken'
                            ? 'text-[#15803d]'
                            : item.status === 'missed'
                              ? 'text-red-700'
                              : item.status === 'due' || item.status === 'pending'
                                ? 'text-amber-700'
                                : 'text-[#4b6353]'
                        }`}
                      >
                        {statusText(item.status)}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => logDose(item.med, item.time, item.slot, 'taken')}
                        className="min-h-[48px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-bold inline-flex items-center gap-1.5 hover:bg-[#166534] cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>{t.medicines.taken}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSnoozeOpenKey((prev) => (prev === item.key ? null : item.key))}
                        className="min-h-[48px] px-4 rounded-xl border border-[#dce6df] bg-[#f6faf7] text-sm font-semibold text-[#112217] cursor-pointer"
                      >
                        {u.snooze}
                      </button>
                      <button
                        type="button"
                        onClick={() => logDose(item.med, item.time, item.slot, 'missed')}
                        className="min-h-[48px] px-4 rounded-xl border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-900 cursor-pointer"
                      >
                        {t.medicines.missed}
                      </button>
                      <button
                        type="button"
                        onClick={() => logDose(item.med, item.time, item.slot, 'skipped_instructed')}
                        className="min-h-[48px] px-4 rounded-xl border border-red-200 text-sm font-semibold text-red-700 cursor-pointer"
                      >
                        {u.skip}
                      </button>
                    </div>

                    {snoozeOpenKey === item.key && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {([5, 10, 15] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => logDose(item.med, item.time, item.slot, 'delayed', m)}
                            className="min-h-[42px] px-4 rounded-xl bg-[#f0fdf4] border border-[#15803d]/40 text-xs sm:text-sm font-bold text-[#0e3a20] cursor-pointer"
                          >
                            {u.snooze} {m}m
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Family Medicine Reminders Quick Card */}
          <section className="rounded-2xl bg-white border border-[#15803d]/30 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#dcfce7] text-[#15803d] flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#0e3a20]">{u.familyOverviewTitle}</h2>
                  <p className="text-xs sm:text-sm text-[#4b6353] max-w-2xl mt-0.5">{u.familyOverviewSub}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('family')}
                className="min-h-[46px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-bold inline-flex items-center gap-2 hover:bg-[#166534] cursor-pointer shrink-0"
              >
                <Users className="w-4 h-4" />
                <span>{familyOverview && familyOverview.members.length > 0 ? u.openFamilyBtn : u.addFamilyBtn}</span>
              </button>
            </div>

            {familyOverview && familyOverview.members.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#dce6df]">
                <div className="text-sm text-[#112217]">
                  <span className="text-xs text-[#4b6353] block">{famT.labels.connectedDevices}</span>
                  <strong className="tabular-nums text-[#0e3a20]">{u.membersCount(familyOverview.members.length)}</strong>
                </div>
                <div className="text-sm text-[#112217]">
                  <span className="text-xs text-[#4b6353] block">{famT.labels.adherenceRate}</span>
                  <strong className="tabular-nums text-[#15803d]">{familyOverview.summary.adherencePercent}%</strong>
                </div>
                <div className="text-sm text-[#112217] tabular-nums">
                  <span className="text-xs text-[#4b6353] block">{famT.tabs.dashboard}</span>
                  <span className="text-[#15803d] font-semibold">{familyOverview.summary.taken} {famT.status.taken}</span> ·{' '}
                  <span className="text-[#0e3a20] font-semibold">{familyOverview.summary.pending} {famT.status.pending}</span> ·{' '}
                  <span className="text-red-700 font-semibold">{familyOverview.summary.missed} {famT.status.missed}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-[#4b6353] pt-2 border-t border-[#dce6df] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#15803d] shrink-0" />
                <span>{u.noFamilyYet}</span>
              </p>
            )}
          </section>

          {/* All Saved Medicines Management List */}
          {medicines.length > 0 && (
            <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#dce6df]">
                <h2 className="text-base font-bold text-[#0e3a20]">
                  {u.savedList} ({medicines.length})
                </h2>
              </div>
              <div className="divide-y divide-[#dce6df]">
                {medicines.map((med) => (
                  <div key={med.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm sm:text-base font-bold text-[#112217]">
                        {med.name} {med.strength}
                        {med.discontinued && <span className="ml-2 text-xs font-semibold text-red-700">· {u.discontinued}</span>}
                        {!med.discontinued && med.paused && (
                          <span className="ml-2 text-xs font-semibold text-amber-700">· {u.paused}</span>
                        )}
                      </p>
                      <p className="text-xs text-[#4b6353] tabular-nums">
                        {med.prescribedDose} · {notifCopy.foodTiming[med.foodTiming]} ·{' '}
                        {(med.reminderTimes || ['08:00']).join(', ')}
                      </p>
                      <p className="text-xs text-[#4b6353] tabular-nums">
                        {med.startDate || now.date}
                        {med.endDate ? ` → ${med.endDate}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(med)}
                        className="min-h-[40px] px-3 rounded-xl border border-[#dce6df] text-xs font-semibold text-[#112217] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> {u.edit}
                      </button>
                      {!med.discontinued && (
                        <button
                          type="button"
                          onClick={() =>
                            patchMed(med.id, { paused: !med.paused }, med.paused ? u.resume : u.pause)
                          }
                          className="min-h-[40px] px-3 rounded-xl border border-[#dce6df] text-xs font-semibold text-[#4b6353] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {med.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                          {med.paused ? u.resume : u.pause}
                        </button>
                      )}
                      {!med.discontinued && (
                        <button
                          type="button"
                          onClick={() => patchMed(med.id, { discontinued: true }, u.discontinued)}
                          className="min-h-[40px] px-3 rounded-xl border border-amber-300 text-xs font-semibold text-amber-800 cursor-pointer"
                        >
                          {u.discontinue}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteMed(med.id)}
                        aria-label={u.remove}
                        className="min-h-[40px] px-3 rounded-xl border border-red-200 text-xs font-semibold text-red-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ---------- TAB 2: EMBEDDED FAMILY MEDICINE REMINDERS ---------- */}
      {tab === 'family' && <FamilyView language={language} embedded timezone={timezone} />}

      {/* ---------- TAB 3: ADD / EDIT MEDICINE ---------- */}
      {tab === 'add' && (
        <form onSubmit={handleSave} className="rounded-2xl bg-white border border-[#dce6df] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#dce6df]">
            <h2 className="text-base sm:text-lg font-bold text-[#0e3a20]">
              {editingMedId ? u.updateMed : t.medicines.addMed}
            </h2>
            <div className="flex flex-wrap gap-2">
              {editingMedId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[42px] px-3.5 rounded-xl border border-[#dce6df] text-xs font-semibold text-[#4b6353] cursor-pointer"
                >
                  {u.cancelEdit}
                </button>
              )}
              <label className="min-h-[42px] px-4 rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 text-sm font-semibold text-[#15803d] inline-flex items-center gap-2 cursor-pointer">
                {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                <span>{scanning ? 'Reading...' : t.medicines.scanRx}</span>
                <input type="file" accept="image/*" onChange={handleScanRx} className="hidden" />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{famT.labels.medName} *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{u.medType}</label>
              <select
                value={medType}
                onChange={(e) => setMedType(e.target.value as MedicineFormType)}
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base"
              >
                {MED_TYPES.map((mt) => (
                  <option key={mt.value} value={mt.value}>
                    {mt.label[language]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{famT.labels.strength}</label>
              <input
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                placeholder="500 mg"
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{famT.labels.dose} *</label>
              <input
                required
                value={dose}
                placeholder="1 tablet"
                onChange={(e) => setDose(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{famT.labels.foodTiming}</label>
              <select
                value={foodTiming}
                onChange={(e) => setFoodTiming(e.target.value as typeof foodTiming)}
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base"
              >
                <option value="before_food">{notifCopy.foodTiming.before_food}</option>
                <option value="after_food">{notifCopy.foodTiming.after_food}</option>
                <option value="with_food">{notifCopy.foodTiming.with_food}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{famT.labels.doctor}</label>
              <input
                value={doctor}
                onChange={(e) => setDoctor(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{u.startDate}</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{u.endDate}</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4b6353] mb-1">{famT.labels.instructions}</label>
              <input
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-base"
              />
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-medium text-[#4b6353]">{famT.labels.reminderTimes}</p>
            <div className="flex flex-wrap gap-2">
              {([
                { id: 'once', label: u.freqOnce },
                { id: 'twice', label: u.freqTwice },
                { id: 'thrice', label: u.freqThrice },
                { id: 'four', label: u.freqFour },
                { id: 'custom', label: u.freqCustom },
              ] as const).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold border cursor-pointer ${
                    freqPreset === p.id
                      ? 'bg-[#15803d] text-white border-[#15803d]'
                      : 'bg-white text-[#112217] border-[#dce6df]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {reminderTimes.map((time, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#dce6df] bg-[#f6faf7] px-2.5 py-1"
                >
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => {
                      const next = [...reminderTimes];
                      next[idx] = e.target.value;
                      setReminderTimes(next);
                      setFreqPreset('custom');
                    }}
                    className="min-h-[40px] bg-transparent text-base tabular-nums outline-none"
                  />
                  {reminderTimes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setReminderTimes((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-[#4b6353] hover:text-red-700 cursor-pointer"
                      aria-label="Remove time"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  setReminderTimes((prev) => [...prev, '14:00']);
                  setFreqPreset('custom');
                }}
                className="min-h-[48px] px-4 rounded-xl border border-dashed border-[#15803d]/50 text-sm font-semibold text-[#15803d] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> {u.addTime}
              </button>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-[#4b6353]">{u.aiSafety}</p>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[50px] px-7 rounded-xl bg-[#15803d] text-white text-base font-bold hover:bg-[#166534] cursor-pointer"
            >
              {saving ? 'Saving...' : editingMedId ? u.updateMed : u.saveMed}
            </button>
          </div>
        </form>
      )}

      {tab === 'add' && <SavedPrescriptions key={`${scanCount}:${language}`} language={language} />}

      {/* ---------- TAB 4: MEDICINE INFO LIBRARY ---------- */}
      {tab === 'library' && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-white border border-[#15803d]/30 p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#0e3a20]">AI Medicine Lookup (Text or Pack Photo)</h2>
            <p className="text-xs text-[#4b6353]">{u.aiSafety}</p>
            <div className="flex flex-wrap gap-2.5">
              <input
                type="text"
                value={aiMedQuery}
                onChange={(e) => setAiMedQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    lookupMedicineAI();
                  }
                }}
                placeholder="Type medicine name or condition (e.g., Dolo 650, Cetirizine, Ashwagandha)..."
                className="flex-1 min-w-[220px] min-h-[46px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-sm"
              />
              <button
                type="button"
                disabled={aiMedLoading || !aiMedQuery.trim()}
                onClick={() => lookupMedicineAI()}
                className="min-h-[46px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {aiMedLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Ask AI</span>
              </button>
              <label className="min-h-[46px] px-4 rounded-xl border border-[#15803d]/30 bg-[#f0fdf4] text-[#15803d] text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                <Camera className="w-4 h-4" />
                <span>Pack Photo</span>
                <input type="file" accept="image/*" onChange={handleMedicinePhoto} className="hidden" />
              </label>
            </div>
            {aiMedResult && (
              <div className="pt-3 mt-2 border-t border-[#dce6df] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#0e3a20]">{aiMedResult.name}</h3>
                    <p className="text-xs text-[#4b6353]">
                      {aiMedResult.genericName} · {aiMedResult.drugClass} · {aiMedResult.system}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      aiMedResult.evidenceLevel === 'evidence_supported' ? 'text-[#15803d]' : 'text-amber-700'
                    }`}
                  >
                    {aiMedResult.evidenceLevel === 'evidence_supported'
                      ? aiText.supported
                      : aiText.limited}
                  </span>
                </div>
                {aiMedResult.allergyWarning && (
                  <p className="text-sm font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2" role="alert">
                    {aiText.allergy}
                  </p>
                )}
                <p className="text-sm text-[#112217]"><strong>{aiText.uses}</strong> {aiMedResult.indications}</p>
                <p className="text-xs text-[#4b6353]"><strong>{aiText.contraindications}</strong> {aiMedResult.contraindications}</p>
                <p className="text-xs text-[#4b6353]"><strong>{aiText.sideEffects}</strong> {aiMedResult.sideEffects}</p>
                <p className="text-xs text-[#4b6353]"><strong>{aiText.interactions}</strong> {aiMedResult.interactions}</p>
                <p className="text-xs text-[#112217]"><strong>{aiText.precautions}</strong> {aiMedResult.precautions}</p>
                {(
                  [
                    [aiText.brands, aiMedResult.brandNames],
                    [aiText.howToTake, aiMedResult.howToTake],
                    [aiText.storage, aiMedResult.storage],
                  ] as const
                ).map(([title, value]) => value && (
                  <p key={title} className="text-xs text-[#4b6353]"><strong>{title}</strong> {value}</p>
                ))}
                <p className="text-xs font-medium text-[#112217]">{aiText.noDose}</p>
                {aiMedResult.checked && (
                  <details className="rounded-xl border border-[#15803d]/30 bg-[#f0fdf4] px-3 py-2">
                    <summary className="text-xs font-semibold text-[#15803d] cursor-pointer">{aiText.checked}</summary>
                    <ul className="mt-2 space-y-1.5 text-xs text-[#112217]">
                      {aiMedResult.checked.sections.flatMap((s) => s.items).map((item) => (
                        <li key={item.text}>{item.text}</li>
                      ))}
                    </ul>
                  </details>
                )}
                <SourceList sources={aiMedResult.sources} language={language} />
                <p className="text-xs text-amber-800">{aiMedResult.safetyDisclaimer}</p>
              </div>
            )}
          </section>

          <div className="flex flex-wrap gap-3">
            <input
              type="search"
              value={refQuery}
              onChange={(e) => setRefQuery(e.target.value)}
              placeholder="Filter reference library..."
              className="flex-1 min-w-[220px] min-h-[46px] rounded-xl border border-[#dce6df] bg-white px-4 text-sm"
            />
            <select
              value={refSystem}
              onChange={(e) => setRefSystem(e.target.value)}
              className="min-h-[46px] rounded-xl border border-[#dce6df] bg-white px-3 text-sm"
            >
              <option value="all">All Systems</option>
              <option value="allopathic">Allopathic</option>
              <option value="generic">Generic</option>
              <option value="ayurvedic">Ayurvedic (Traditional)</option>
              <option value="homeopathic">Homeopathic (Limited evidence)</option>
            </select>
          </div>
          <div className="divide-y divide-[#dce6df] rounded-2xl bg-white border border-[#dce6df]">
            {refList.map((m) => (
              <div key={m.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#0e3a20]">{m.name}</h3>
                    <p className="text-xs text-[#4b6353]">
                      {m.genericName} · {m.drugClass} · {m.system}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      m.evidenceLevel === 'evidence_supported' ? 'text-[#15803d]' : 'text-amber-700'
                    }`}
                  >
                    {m.evidenceLevel === 'evidence_supported'
                      ? 'Evidence-supported reference'
                      : 'Traditional / limited evidence'}
                  </span>
                </div>
                <p className="text-sm text-[#112217]"><strong>Uses:</strong> {m.indications}</p>
                <p className="text-xs text-[#4b6353]"><strong>Contraindications:</strong> {m.contraindications}</p>
                <p className="text-xs text-[#4b6353]"><strong>Side effects:</strong> {m.sideEffects}</p>
                <p className="text-xs text-[#4b6353]"><strong>Interactions:</strong> {m.interactions}</p>
                <p className="text-xs text-[#112217]"><strong>Precaution:</strong> {m.precautions}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
