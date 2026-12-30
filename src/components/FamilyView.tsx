import {
  AlertTriangle,
  Bell,
  Check,
  Clock,
  Edit3,
  Lock,
  Pause,
  Mail,
  Phone,
  Pill,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ApiError, apiFetch, canRetryLater, getAuthToken, getFamilyToken, setFamilyToken, signOutFamily } from '../lib/api';
import { RememberMe } from './RememberMe';
import { FAMILY_I18N } from '../lib/familyI18n';
import { useCooldown } from '../lib/useCooldown';
import { STATUS_TEXT } from '../lib/i18n';
import {
  diagnoseNotificationPermission,
  getNowInTimezone,
  playChannelSound,
  requestNotificationPermissionDetailed,
  speakReminderVoice,
} from '../lib/notifications';
import { showLocalNotification } from '../lib/speech';
import type {
  FamilyMedicinePublic,
  FamilyOverviewPayload,
  FamilyRole,
  FrequencyPreset,
  Language,
  MedicineFormType,
} from '../types';

const OFFLINE_FAMILY_CACHE = 'svayu_family_schedule_cache_v1';
const OFFLINE_FAMILY_QUEUE = 'svayu_family_ack_queue_v1';

interface QueuedAck {
  memberId: string;
  medicineId: string;
  scheduledTime: string;
  date: string;
  status: 'taken' | 'snoozed' | 'skipped';
  snoozeMinutes?: number;
  /** When the person answered, for an answer that is sent later. */
  answeredAt?: string;
}

interface ReportPayload {
  range: 'weekly' | 'monthly';
  daily: Array<{
    date: string;
    label: string;
    taken: number;
    missed: number;
    skipped: number;
    expected: number;
    adherence: number;
  }>;
  memberStats: Array<{
    memberId: string;
    name: string;
    relationship: string;
    taken: number;
    missed: number;
    skipped: number;
    adherence: number;
  }>;
}

const PRESET_TIMES: Record<Exclude<FrequencyPreset, 'custom'>, string[]> = {
  once: ['08:00'],
  twice: ['08:00', '20:00'],
  thrice: ['08:00', '14:00', '20:00'],
  four: ['08:00', '12:00', '16:00', '20:00'],
};

const MED_TYPES: MedicineFormType[] = [
  'tablet',
  'capsule',
  'syrup',
  'drops',
  'injection',
  'inhaler',
  'powder',
  'ointment',
  'other',
];

function readQueue(): QueuedAck[] {
  try {
    const raw = localStorage.getItem(OFFLINE_FAMILY_QUEUE);
    return raw ? (JSON.parse(raw) as QueuedAck[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedAck[]) {
  try {
    localStorage.setItem(OFFLINE_FAMILY_QUEUE, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

const CONSENT_ROWS = [
  { key: 'shareScheduleWithOwner', label: 'shareSchedule' },
  { key: 'shareAdherenceReports', label: 'shareReports' },
  { key: 'missedDoseAlertsToCaregivers', label: 'missedAlerts' },
] as const;

export function FamilyView({
  language,
  embedded = false,
  timezone = 'Asia/Kolkata',
}: {
  language: Language;
  embedded?: boolean;
  timezone?: string;
}) {
  const t = FAMILY_I18N[language];
  const [tab, setTab] = useState<'dashboard' | 'myPhone' | 'invite' | 'medicines' | 'reports'>('dashboard');
  const [overview, setOverview] = useState<FamilyOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'taken' | 'pending' | 'missed'>('all');
  const [snoozeOpenKey, setSnoozeOpenKey] = useState<string | null>(null);

  const [liveBanner, setLiveBanner] = useState<{
    title: string;
    body: string;
    kind: 'reminder' | 'missed';
    memberId: string;
    medicineId: string;
    scheduledTime: string;
    date: string;
  } | null>(null);
  const [offlineQueueCount, setOfflineQueueCount] = useState(() => readQueue().length);

  // Invite form
  const [invName, setInvName] = useState('');
  const [invRel, setInvRel] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<Exclude<FamilyRole, 'owner'>>('family_member');
  const [invLang, setInvLang] = useState<Language>(language);
  const [invResult, setInvResult] = useState<{
    name: string;
    emailSent: boolean;
  } | null>(null);
  const [sendingInvite, setSendingInvite] = useState(false);

  // OTP Verify / Member Sign-In form
  const [otpEmail, setOtpEmail] = useState('');
  const codeCooldown = useCooldown();
  const [otpCode, setOtpCode] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('');
  // What a person agrees to share when they accept the invitation
  const [joinConsent, setJoinConsent] = useState({
    shareScheduleWithOwner: true,
    shareAdherenceReports: true,
    missedDoseAlertsToCaregivers: false,
  });
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  // Medicine Add/Edit form
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medName, setMedName] = useState('');
  const [medStrength, setMedStrength] = useState('');
  const [medType, setMedType] = useState<MedicineFormType>('tablet');
  const [medDose, setMedDose] = useState('');
  const [freqPreset, setFreqPreset] = useState<FrequencyPreset>('twice');
  const [reminderTimes, setReminderTimes] = useState<string[]>(['08:00', '20:00']);
  const [foodTiming, setFoodTiming] = useState<'before_food' | 'after_food' | 'with_food'>('after_food');
  const [startDate, setStartDate] = useState(() => getNowInTimezone(timezone).date);
  const [endDate, setEndDate] = useState('');
  const [doctor, setDoctor] = useState('');
  const [instructions, setInstructions] = useState('');
  const [savingMed, setSavingMed] = useState(false);

  // Reports
  // On: family members sign in on their own phone, for reminders
  const [remember, setRemember] = useState(true);
  const [reportRange, setReportRange] = useState<'weekly' | 'monthly'>('weekly');
  const [reportData, setReportData] = useState<ReportPayload | null>(null);

  const loadOverview = useCallback(async () => {
    if (!getFamilyToken() && !getAuthToken()) {
      setOverview(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<FamilyOverviewPayload>('/api/family/overview', {}, false, true);
      setOverview(data);
      setError('');
      try {
        localStorage.setItem(OFFLINE_FAMILY_CACHE, JSON.stringify(data));
      } catch {
        // ignore quota errors
      }
      if (!selectedMemberId && data.members.length > 0) {
        const firstManageable = data.members.find((m) => m.hasConsentToManage) || data.members[0];
        setSelectedMemberId(firstManageable.id);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        // The server refused this session, so stop showing what it loaded earlier
        if (err.status === 401 || err.status === 403) {
          const wasMember = getFamilyToken() !== null;
          setFamilyToken(null);
          setOverview(null);
          localStorage.removeItem(OFFLINE_FAMILY_CACHE);
          if (wasMember && getAuthToken()) loadOverview(); // fall back to the owner's own session
        }
      } else {
        // Offline fallback to cached schedule display (read-only)
        try {
          const cached = localStorage.getItem(OFFLINE_FAMILY_CACHE);
          if (cached) {
            setOverview(JSON.parse(cached) as FamilyOverviewPayload);
          }
        } catch {
          // ignore
        }
      }
      setError(err instanceof Error ? err.message : 'Unable to load family data');
    } finally {
      setLoading(false);
    }
  }, [selectedMemberId]);

  const loadReports = useCallback(async (range: 'weekly' | 'monthly') => {
    try {
      const data = await apiFetch<ReportPayload>(`/api/family/reports?range=${range}`, {}, false, true);
      setReportData(data);
    } catch {
      // ignore if offline
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab === 'reports') {
      loadReports(reportRange);
    }
  }, [tab, reportRange, loadReports]);

  // Flush queued offline acknowledgements on reconnect
  const flushOfflineQueue = useCallback(async () => {
    const queue = readQueue();
    if (queue.length === 0 || !navigator.onLine) return;
    const remaining: QueuedAck[] = [];
    for (const item of queue) {
      try {
        await apiFetch(
          '/api/family/doses/ack',
          { method: 'POST', body: JSON.stringify(item) },
          false,
          true
        );
      } catch (err) {
        if (canRetryLater(err)) remaining.push(item);
        else setError(STATUS_TEXT[language].answerRejected);
      }
    }
    writeQueue(remaining);
    setOfflineQueueCount(remaining.length);
    if (remaining.length < queue.length) {
      setNotice('Synced offline dose records.');
      loadOverview();
    }
  }, [loadOverview, language]);

  useEffect(() => {
    window.addEventListener('online', flushOfflineQueue);
    flushOfflineQueue();
    return () => window.removeEventListener('online', flushOfflineQueue);
  }, [flushOfflineQueue]);

  // Live SSE cross-device stream for this session (owner/member/caregiver)
  useEffect(() => {
    if (!(getFamilyToken() || getAuthToken()) || !overview) return;
    let es: EventSource | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    // Each ticket opens the stream once, so every reconnection asks for a new one
    const connect = async () => {
      try {
        const { ticket } = await apiFetch<{ ticket: string }>('/api/family/stream-ticket', { method: 'POST' }, false, true);
        if (stopped) return;
        es = new EventSource(`/api/family/stream?ticket=${encodeURIComponent(ticket)}`);
        listen(es);
        es.onerror = () => {
          es?.close();
          reconnect();
        };
      } catch (err) {
        // The server refused this session, so asking again would not help
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return;
        reconnect();
      }
    };
    const reconnect = () => {
      clearTimeout(retry);
      if (!stopped) retry = setTimeout(connect, 5000);
    };

    const listen = (es: EventSource) => {

    es.addEventListener('reminder', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as {
          memberId: string;
          memberName: string;
          medicineId: string;
          medicineName: string;
          prescribedDose: string;
          scheduledTime: string;
          date: string;
        };
        const title = `${d.medicineName} (${d.prescribedDose})`;
        const body = `${d.memberName} · ${d.scheduledTime}`;
        setLiveBanner({ title, body, kind: 'reminder', ...d });
        playChannelSound('bell');
        speakReminderVoice(`${title}. ${body}`, language);
        showLocalNotification(title, body);
        loadOverview();
      } catch {
        // ignore parse error
      }
    });

    es.addEventListener('missed_alert', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as {
          memberId: string;
          memberName: string;
          medicineId: string;
          medicineName: string;
          prescribedDose: string;
          scheduledTime: string;
          date: string;
        };
        const title = `Missed Dose: ${d.memberName}`;
        const body = `${d.medicineName} (${d.prescribedDose}) · ${d.scheduledTime}`;
        setLiveBanner({ title, body, kind: 'missed', ...d });
        playChannelSound('bell');
        speakReminderVoice(`${title}. ${body}`, language);
        showLocalNotification(title, body);
        loadOverview();
      } catch {
        // ignore
      }
    });

    es.addEventListener('dose_updated', () => {
      loadOverview();
    });
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      es?.close();
    };
  }, [overview?.session.userId, overview?.session.role, loadOverview]);

  const handleAck = async (
    memberId: string,
    medicineId: string,
    scheduledTime: string,
    date: string,
    status: 'taken' | 'snoozed' | 'skipped' | 'missed',
    snoozeMinutes?: number
  ) => {
    setError('');
    setSnoozeOpenKey(null);
    if (status === 'missed') {
      try {
        await apiFetch(
          '/api/family/doses/ack',
          { method: 'POST', body: JSON.stringify({ memberId, medicineId, scheduledTime, date, status }) },
          false,
          true
        );
        setNotice('Dose marked Missed.');
        loadOverview();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not mark dose missed.');
      }
      return;
    }
    const answeredAt = new Date().toISOString();
    const payload: QueuedAck = { memberId, medicineId, scheduledTime, date, status, snoozeMinutes };
    try {
      await apiFetch('/api/family/doses/ack', { method: 'POST', body: JSON.stringify(payload) }, false, true);
      setNotice(
        status === 'taken'
          ? 'Dose marked Taken.'
          : status === 'snoozed'
            ? `Reminder snoozed for ${snoozeMinutes || 10} minutes.`
            : 'Dose marked Skipped.'
      );
      if (liveBanner && liveBanner.medicineId === medicineId && liveBanner.scheduledTime === scheduledTime) {
        setLiveBanner(null);
      }
      loadOverview();
    } catch (err) {
      if (!canRetryLater(err)) {
        setError(err instanceof Error ? err.message : STATUS_TEXT[language].answerRejected);
        loadOverview();
        return;
      }
      const next = [...readQueue(), { ...payload, answeredAt }];
      writeQueue(next);
      setOfflineQueueCount(next.length);
      setNotice('Offline: saved locally and will sync when internet returns.');
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingInvite(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{
        member: { name: string };
        emailSent: boolean;
      }>(
        '/api/family/members/invite',
        {
          method: 'POST',
          body: JSON.stringify({
            name: invName.trim(),
            relationship: invRel.trim(),
            email: invEmail.trim(),
            role: invRole,
            language: invLang,
          }),
        },
        false,
        true
      );
      setInvResult({ name: res.member.name, emailSent: res.emailSent });
      setOtpEmail(invEmail.trim());
      setInvName('');
      setInvRel('');
      setInvEmail('');
      if (res.emailSent) setNotice(`The invitation for ${res.member.name} was emailed.`);
      else setError(`${res.member.name} was added, but the invitation email was not confirmed as sent.`);
      loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite member');
    } finally {
      setSendingInvite(false);
    }
  };

  const handleResendInvite = async (memberId: string) => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/family/members/${memberId}/resend-invite`, { method: 'POST', body: '{}' }, false, true);
      setNotice('The invitation was emailed again.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the invitation');
    }
  };

  const handleRequestOtp = async () => {
    if (!otpEmail.trim()) return;
    setError('');
    try {
      const res = await apiFetch<{ message: string }>(
        '/api/family/otp/send',
        { method: 'POST', body: JSON.stringify({ email: otpEmail.trim() }) }
      );
      codeCooldown.start(60);
      setNotice(res.message);
    } catch (err) {
      codeCooldown.startFrom(err);
      setError(err instanceof Error ? err.message : 'Could not send verification code');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingOtp(true);
    setError('');
    try {
      const res = await apiFetch<{
        token: string;
        session: { role: FamilyRole; name: string; memberId?: string };
      }>('/api/family/otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          email: otpEmail.trim(),
          otp: otpCode.trim(),
          deviceLabel: deviceLabel.trim() || undefined,
          platform: 'android',
          acceptInvitation: true,
          remember,
          consent: joinConsent,
        }),
      });
      setFamilyToken(res.token);
      setOtpCode('');
      setNotice(`Connected as ${res.session.name} (${t.roles[res.session.role]}).`);
      setTab('myPhone');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleSwitchToOwner = async () => {
    signOutFamily();
    localStorage.removeItem(OFFLINE_FAMILY_CACHE);
    if (getAuthToken()) setNotice('Switched back to Owner View.');
    setTab('dashboard');
    await loadOverview();
  };

  const handleConsentUpdate = async (
    memberId: string,
    next: { shareScheduleWithOwner: boolean; shareAdherenceReports: boolean; missedDoseAlertsToCaregivers: boolean }
  ) => {
    try {
      await apiFetch(
        `/api/family/members/${memberId}/consent`,
        { method: 'PUT', body: JSON.stringify(next) },
        false,
        true
      );
      setNotice('Consent preferences updated.');
      loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update consent');
    }
  };

  const handleRevoke = async (memberId: string) => {
    try {
      await apiFetch(`/api/family/members/${memberId}/revoke`, { method: 'POST' }, false, true);
      setNotice('Access revoked immediately. Reminders and sharing stopped.');
      loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke access');
    }
  };

  const handleRegisterDevice = async (memberId: string) => {
    setError('');
    try {
      const report = await requestNotificationPermissionDetailed();
      const diag = diagnoseNotificationPermission();
      await apiFetch(
        '/api/family/devices/register',
        {
          method: 'POST',
          body: JSON.stringify({
            memberId,
            label: deviceLabel.trim() || 'My Android Phone',
            platform: 'android',
            notificationsEnabled: report.permission === 'granted' || !diag.supported,
          }),
        },
        false,
        true
      );
      if (report.permission === 'granted') {
        setNotice('Phone registered & system notifications enabled on this device.');
      } else {
        setNotice('Phone registered for live in-app & voice alerts.');
        setError(report.guidance);
      }
      loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not register device');
    }
  };

  const handleTestAlert = async (memberId: string) => {
    try {
      await apiFetch(`/api/family/members/${memberId}/test-alert`, { method: 'POST' }, false, true);
      setNotice('Test reminder delivered to the member’s device stream.');
      loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send test alert');
    }
  };

  const resetMedForm = () => {
    setEditingMedId(null);
    setMedName('');
    setMedStrength('');
    setMedType('tablet');
    setMedDose('');
    setFreqPreset('twice');
    setReminderTimes(['08:00', '20:00']);
    setFoodTiming('after_food');
    setStartDate(getNowInTimezone(timezone).date);
    setEndDate('');
    setDoctor('');
    setInstructions('');
  };

  const startEditMed = (med: FamilyMedicinePublic) => {
    setEditingMedId(med.id);
    setSelectedMemberId(med.memberId);
    setMedName(med.name);
    setMedStrength(med.strength);
    setMedType(med.medicineType);
    setMedDose(med.prescribedDose);
    setFreqPreset(med.frequencyPreset);
    setReminderTimes(med.reminderTimes);
    setFoodTiming(med.foodTiming);
    setStartDate(med.startDate);
    setEndDate(med.endDate);
    setDoctor(med.prescribingDoctor);
    setInstructions(med.instructions);
    setTab('medicines');
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMemberId) {
      setError('Select a family member first.');
      return;
    }
    setSavingMed(true);
    setError('');
    try {
      const body = {
        memberId: selectedMemberId,
        name: medName.trim(),
        strength: medStrength.trim(),
        medicineType: medType,
        prescribedDose: medDose.trim(),
        frequencyPreset: freqPreset,
        reminderTimes,
        foodTiming,
        startDate,
        endDate,
        prescribingDoctor: doctor.trim(),
        instructions: instructions.trim(),
      };
      if (editingMedId) {
        await apiFetch(`/api/family/medicines/${editingMedId}`, { method: 'PUT', body: JSON.stringify(body) }, false, true);
        setNotice('Medicine updated.');
      } else {
        await apiFetch('/api/family/medicines', { method: 'POST', body: JSON.stringify(body) }, false, true);
        setNotice('Medicine schedule added.');
      }
      resetMedForm();
      loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save medicine');
    } finally {
      setSavingMed(false);
    }
  };

  const handleToggleMed = async (med: FamilyMedicinePublic, patch: { paused?: boolean; discontinued?: boolean }) => {
    try {
      await apiFetch(`/api/family/medicines/${med.id}`, { method: 'PUT', body: JSON.stringify(patch) }, false, true);
      setNotice(patch.discontinued ? 'Medicine discontinued.' : patch.paused ? 'Reminder paused.' : 'Reminder resumed.');
      loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const filteredSchedule = useMemo(() => {
    if (!overview) return [];
    if (statusFilter === 'all') return overview.todaySchedule;
    return overview.todaySchedule.filter((s) => s.status === statusFilter);
  }, [overview, statusFilter]);

  // No family or patient session: only the member OTP sign-in form is shown
  const signedOut = !loading && !overview && !getFamilyToken() && !getAuthToken();
  const activeSession = overview?.session;
  const isMemberSession = activeSession && activeSession.role !== 'owner';
  const myMemberRecord = overview?.members.find((m) => m.id === activeSession?.memberId) || null;

  const foodLabel = (ft: 'before_food' | 'after_food' | 'with_food') =>
    ft === 'before_food' ? t.labels.beforeFood : ft === 'after_food' ? t.labels.afterFood : t.labels.withFood;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        {!embedded ? (
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0e3a20]">{t.title}</h1>
            <p className="mt-1.5 text-sm sm:text-base text-[#4b6353] max-w-2xl">{t.subtitle}</p>
          </div>
        ) : (
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0e3a20]">{t.title}</h2>
            <p className="mt-0.5 text-xs sm:text-sm text-[#4b6353] max-w-2xl">{t.labels.aiSafetyNote}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {activeSession && (
            <div className="min-h-[42px] px-3.5 rounded-xl bg-[#f0fdf4] border border-[#dce6df] text-xs font-semibold text-[#0e3a20] inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#15803d]" />
              <span>
                {activeSession.name} · {t.roles[activeSession.role]}
              </span>
            </div>
          )}
          {isMemberSession && (
            <button
              type="button"
              onClick={handleSwitchToOwner}
              className="min-h-[42px] px-3.5 rounded-xl border border-[#dce6df] bg-white text-xs font-semibold text-[#112217] hover:bg-[#f6faf7] cursor-pointer"
            >
              {getAuthToken() ? t.actions.backToOwner : 'Sign Out'}
            </button>
          )}
          <button
            type="button"
            onClick={loadOverview}
            className="min-h-[42px] px-3 rounded-xl border border-[#dce6df] bg-white text-[#4b6353] hover:text-[#15803d] cursor-pointer"
            aria-label="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Incoming Cross-Device Alert Banner */}
      {liveBanner && (
        <div
          className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
            liveBanner.kind === 'missed'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-[#f0fdf4] border-[#15803d] text-[#0e3a20]'
          }`}
        >
          <div className="flex items-start gap-3">
            <Bell className="w-6 h-6 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-bold">{liveBanner.title}</p>
              <p className="text-sm opacity-90">{liveBanner.body}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {liveBanner.kind === 'reminder' && liveBanner.medicineId !== 'test' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    handleAck(
                      liveBanner.memberId,
                      liveBanner.medicineId,
                      liveBanner.scheduledTime,
                      liveBanner.date,
                      'taken'
                    )
                  }
                  className="min-h-[48px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-bold cursor-pointer"
                >
                  {t.actions.taken}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAck(
                      liveBanner.memberId,
                      liveBanner.medicineId,
                      liveBanner.scheduledTime,
                      liveBanner.date,
                      'snoozed',
                      10
                    )
                  }
                  className="min-h-[48px] px-4 rounded-xl bg-white border border-[#dce6df] text-sm font-semibold cursor-pointer"
                >
                  {t.actions.snooze} 10m
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setLiveBanner(null)}
              className="min-h-[48px] px-3 rounded-xl bg-white/80 border border-[#dce6df] cursor-pointer"
              aria-label="Dismiss alert"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">{error}</div>
      )}
      {notice && (
        <div className="rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 px-4 py-3 text-sm text-[#0e3a20]">{notice}</div>
      )}
      {offlineQueueCount > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between">
          <span>{offlineQueueCount} offline dose action(s) waiting to sync.</span>
          <button
            type="button"
            onClick={flushOfflineQueue}
            className="font-semibold underline cursor-pointer"
          >
            Sync Now
          </button>
        </div>
      )}

      {/* Large Elderly-Friendly Tab Bar */}
      <div className={`flex-wrap gap-2 p-1.5 bg-[#e8f2ec] rounded-2xl w-fit ${signedOut ? 'hidden' : 'flex'}`}>
        {([
          { id: 'dashboard', label: t.tabs.dashboard, icon: Users },
          { id: 'myPhone', label: t.tabs.myPhone, icon: Smartphone },
          { id: 'invite', label: t.tabs.invite, icon: UserPlus },
          { id: 'medicines', label: t.tabs.medicines, icon: Pill },
          { id: 'reports', label: t.tabs.reports, icon: ShieldCheck },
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

      {signedOut && (
        <p className="text-sm text-[#4b6353]">
          Invited by a family member? Verify your email address below. To manage your own family, sign in from Home first.
        </p>
      )}

      {loading && !overview && (
        <div className="rounded-2xl bg-white border border-[#dce6df] p-8 text-center text-sm text-[#4b6353]">
          Loading family medicine schedule...
        </div>
      )}

      {/* TAB 1: FAMILY DASHBOARD */}
      {tab === 'dashboard' && overview && (
        <div className="space-y-6">
          {/* 4-Column KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-5 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs font-medium text-[#4b6353]">{t.status.taken}</p>
              <p className="mt-2 text-3xl font-bold text-[#15803d] tabular-nums">{overview.summary.taken}</p>
            </div>
            <div className="p-5 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs font-medium text-[#4b6353]">{t.status.pending}</p>
              <p className="mt-2 text-3xl font-bold text-[#0e3a20] tabular-nums">{overview.summary.pending}</p>
            </div>
            <div className="p-5 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs font-medium text-[#4b6353]">{t.status.missed}</p>
              <p className="mt-2 text-3xl font-bold text-red-700 tabular-nums">{overview.summary.missed}</p>
            </div>
            <div className="p-5 rounded-2xl bg-white border border-[#dce6df]">
              <p className="text-xs font-medium text-[#4b6353]">{t.labels.adherenceRate}</p>
              <p className="mt-2 text-3xl font-bold text-[#0e3a20] tabular-nums">
                {overview.summary.adherencePercent}%
              </p>
            </div>
          </div>

          {/* Caregiver Missed-Dose Alerts (Only shown when member consented!) */}
          {overview.alerts.length > 0 && (
            <section className="rounded-2xl bg-amber-50 border border-amber-300 p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-base">
                <AlertTriangle className="w-5 h-5" />
                <span>Active Consented Alerts</span>
              </div>
              <div className="divide-y divide-amber-200/70">
                {overview.alerts.map((a) => (
                  <div key={a.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-950">
                    <span>
                      <strong>{a.memberName}</strong> · {a.medicineName} ({a.prescribedDose}) at{' '}
                      <span className="tabular-nums font-semibold">{a.scheduledTime}</span>
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide">
                      {a.kind === 'caregiver_missed_alert' ? t.status.missed : t.status.pending}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Connected Family Members */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#0e3a20]">Connected Family Members ({overview.members.length})</h2>
              <button
                type="button"
                onClick={() => setTab('invite')}
                className="min-h-[44px] px-4 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{t.actions.addMember}</span>
              </button>
            </div>

            {overview.members.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#dce6df] p-8 text-center space-y-3">
                <p className="text-base text-[#4b6353]">{t.labels.noMembers}</p>
                <button
                  type="button"
                  onClick={() => setTab('invite')}
                  className="min-h-[50px] px-6 rounded-xl bg-[#15803d] text-white text-sm font-bold cursor-pointer"
                >
                  {t.actions.addMember}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {overview.members.map((m) => (
                  <div key={m.id} className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-[#0e3a20]">{m.name}</h3>
                        <p className="text-sm text-[#4b6353]">
                          {m.relationship} · {t.roles[m.role]}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold ${
                          m.status === 'active'
                            ? 'text-[#15803d]'
                            : m.status === 'revoked' || m.status === 'declined'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {t.status[m.status]}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs text-[#4b6353]">
                      <p className="flex items-center gap-1.5">
                        {m.contactType === 'email' ? <Mail className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
                        <span className="tabular-nums break-all">{m.phoneMasked}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>
                          {t.labels.connectedDevices}: {m.devices.length}
                          {m.devices.some((d) => d.online) ? ' · Online' : ''}
                        </span>
                      </p>
                      {m.inviteCode && m.contactType !== 'email' && (
                        <p className="text-[#0e3a20] font-semibold">
                          Invite Code: <span className="tabular-nums">{m.inviteCode}</span>
                        </p>
                      )}
                      <p>
                        Missed alerts consent:{' '}
                        <strong>{m.consent.missedDoseAlertsToCaregivers ? 'Allowed' : 'Off'}</strong>
                      </p>
                    </div>

                    {overview.session.role === 'owner' && m.status !== 'revoked' && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[#dce6df]">
                        <button
                          type="button"
                          onClick={() => handleTestAlert(m.id)}
                          className="min-h-[40px] px-3 rounded-lg bg-[#f0fdf4] border border-[#15803d]/30 text-xs font-semibold text-[#15803d] cursor-pointer"
                        >
                          {t.actions.testAlert}
                        </button>
                        {m.status === 'invited' && m.contactType === 'email' && (
                          <button
                            type="button"
                            onClick={() => handleResendInvite(m.id)}
                            className="min-h-[40px] px-3 rounded-lg border border-[#dce6df] text-xs font-semibold text-[#15803d] cursor-pointer"
                          >
                            {t.actions.resendInvite}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRevoke(m.id)}
                          className="min-h-[40px] px-3 rounded-lg border border-red-200 text-xs font-semibold text-red-700 cursor-pointer"
                        >
                          {t.actions.revokeAccess}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Today's Family Schedule */}
          <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[#0e3a20]">Today’s Schedule ({overview.today})</h2>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'taken', 'pending', 'missed'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      statusFilter === f
                        ? 'bg-[#15803d] text-white border-[#15803d]'
                        : 'bg-[#f6faf7] text-[#4b6353] border-[#dce6df]'
                    }`}
                  >
                    {f === 'all' ? 'All' : t.status[f]}
                  </button>
                ))}
              </div>
            </div>

            {filteredSchedule.length === 0 ? (
              <p className="text-sm text-[#4b6353] py-6 text-center">{t.labels.noSchedule}</p>
            ) : (
              <div className="divide-y divide-[#dce6df]">
                {filteredSchedule.map((item) => (
                  <div key={item.key} className="py-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-base font-bold text-[#0e3a20]">
                        {item.medicineName} {item.strength} ·{' '}
                        <span className="tabular-nums text-[#15803d]">{item.scheduledTime}</span>
                      </p>
                      <p className="text-sm text-[#4b6353]">
                        <strong>{item.memberName}</strong> ({item.relationship}) · {item.prescribedDose} ·{' '}
                        {foodLabel(item.foodTiming)}
                      </p>
                      {item.instructions && (
                        <p className="text-xs text-[#4b6353]">{item.instructions}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-bold mr-1 ${
                          item.status === 'taken'
                            ? 'text-[#15803d]'
                            : item.status === 'missed'
                              ? 'text-red-700'
                              : item.status === 'skipped'
                                ? 'text-amber-700'
                                : 'text-[#4b6353]'
                        }`}
                      >
                        {t.status[item.status]}
                      </span>
                      {overview.session.role !== 'caregiver' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleAck(
                                item.memberId,
                                item.medicineId,
                                item.scheduledTime,
                                item.date,
                                'taken'
                              )
                            }
                            className="min-h-[46px] px-4 rounded-xl bg-[#15803d] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>{t.actions.taken}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSnoozeOpenKey((prev) => (prev === item.key ? null : item.key))
                            }
                            className="min-h-[46px] px-3.5 rounded-xl border border-[#dce6df] bg-[#f6faf7] text-sm font-semibold text-[#112217] cursor-pointer"
                          >
                            {t.actions.snooze}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleAck(
                                item.memberId,
                                item.medicineId,
                                item.scheduledTime,
                                item.date,
                                'missed'
                              )
                            }
                            className="min-h-[46px] px-3.5 rounded-xl border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-900 cursor-pointer"
                          >
                            {t.status.missed}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleAck(
                                item.memberId,
                                item.medicineId,
                                item.scheduledTime,
                                item.date,
                                'skipped'
                              )
                            }
                            className="min-h-[46px] px-3.5 rounded-xl border border-red-200 text-sm font-semibold text-red-700 cursor-pointer"
                          >
                            {t.actions.skip}
                          </button>
                        </>
                      )}
                    </div>

                    {snoozeOpenKey === item.key && (
                      <div className="w-full flex flex-wrap gap-2 pt-2">
                        {([5, 10, 15] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              handleAck(
                                item.memberId,
                                item.medicineId,
                                item.scheduledTime,
                                item.date,
                                'snoozed',
                                m
                              )
                            }
                            className="min-h-[42px] px-4 rounded-xl bg-[#f0fdf4] border border-[#15803d]/40 text-xs font-bold text-[#0e3a20] cursor-pointer"
                          >
                            {t.actions.snooze} {m} min
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: MY PHONE ALERTS (Dedicated Member Device Experience) */}
      {(tab === 'myPhone' || signedOut) && (overview || signedOut) && (
        <div className="space-y-6">
          {/* Switch / Sign in on this phone via OTP */}
          {!isMemberSession ? (
            <form onSubmit={handleVerifyOtp} className="rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Smartphone className="w-6 h-6 text-[#15803d] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-lg font-bold text-[#0e3a20]">Sign In on Family Member’s Phone</h2>
                  <p className="text-sm text-[#4b6353]">
                    Enter the email address your family invited, ask for a code, and type it below. This phone then receives only your personal reminders.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={otpEmail}
                  onChange={(e) => setOtpEmail(e.target.value)}
                  placeholder={t.labels.email}
                  aria-label={t.labels.email}
                  className="min-h-[50px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-base"
                />
                <input
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  placeholder="Phone name (e.g., Amma’s Samsung)"
                  className="min-h-[50px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-base"
                />
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={codeCooldown.left > 0}
                  className="min-h-[50px] px-4 rounded-xl border border-[#15803d] text-[#15803d] text-sm font-bold hover:bg-[#f0fdf4] disabled:opacity-50 cursor-pointer"
                >
                  {t.actions.sendCode}{codeCooldown.left > 0 ? ` (${codeCooldown.left})` : ''}
                </button>
              </div>
              <div className="flex flex-wrap gap-3 items-center">
                <input
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder={t.labels.enterOtp}
                  className="w-48 min-h-[50px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-lg font-bold tracking-widest tabular-nums"
                />
                {CONSENT_ROWS.map((row) => (
                  <label key={row.key} className="flex items-center gap-2 text-sm text-[#112217]">
                    <input
                      type="checkbox"
                      checked={joinConsent[row.key]}
                      onChange={(e) => setJoinConsent({ ...joinConsent, [row.key]: e.target.checked })}
                      className="w-5 h-5 accent-[#15803d]"
                    />
                    <span>{t.labels[row.label]}</span>
                  </label>
                ))}
                <RememberMe checked={remember} onChange={setRemember} language={language} />
                <button
                  type="submit"
                  disabled={verifyingOtp || otpCode.length !== 6}
                  className="min-h-[50px] px-6 rounded-xl bg-[#15803d] text-white text-base font-bold disabled:opacity-50 cursor-pointer"
                >
                  {verifyingOtp ? 'Verifying...' : t.actions.verifyOtp}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-6">
              {/* Elderly-friendly big medicine action cards */}
              <div className="rounded-2xl bg-[#f0fdf4] border border-[#15803d]/30 p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-[#0e3a20]">{activeSession?.name}</h2>
                  <p className="text-sm text-[#4b6353]">{t.roles[activeSession!.role]} · Alerts delivered directly to this phone</p>
                </div>
                {myMemberRecord && (
                  <button
                    type="button"
                    onClick={() => handleRegisterDevice(myMemberRecord.id)}
                    className="min-h-[50px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Bell className="w-4 h-4" />
                    <span>{t.actions.registerPhone}</span>
                  </button>
                )}
              </div>

              <div className="space-y-4">
                {overview.todaySchedule.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-[#dce6df] p-8 text-center text-base text-[#4b6353]">
                    {t.labels.noSchedule}
                  </div>
                ) : (
                  overview.todaySchedule.map((item) => (
                    <div key={item.key} className="rounded-3xl bg-white border-2 border-[#dce6df] p-6 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-2xl font-bold text-[#0e3a20]">
                            {item.medicineName} {item.strength}
                          </p>
                          <p className="mt-1 text-lg text-[#4b6353]">
                            {item.prescribedDose} · {foodLabel(item.foodTiming)}
                          </p>
                        </div>
                        <span className="text-2xl font-bold text-[#15803d] tabular-nums inline-flex items-center gap-1.5">
                          <Clock className="w-6 h-6" />
                          {item.scheduledTime}
                        </span>
                      </div>
                      {item.instructions && (
                        <p className="text-base text-[#112217] bg-[#f6faf7] rounded-xl px-4 py-2.5">{item.instructions}</p>
                      )}
                      {activeSession?.role === 'family_member' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              handleAck(item.memberId, item.medicineId, item.scheduledTime, item.date, 'taken')
                            }
                            className="min-h-[60px] rounded-2xl bg-[#15803d] text-white text-lg font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Check className="w-6 h-6" />
                            <span>{t.actions.taken}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleAck(item.memberId, item.medicineId, item.scheduledTime, item.date, 'snoozed', 10)
                            }
                            className="min-h-[60px] rounded-2xl border-2 border-[#15803d]/40 bg-[#f0fdf4] text-[#0e3a20] text-lg font-bold cursor-pointer"
                          >
                            {t.actions.snooze} (10m)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleAck(item.memberId, item.medicineId, item.scheduledTime, item.date, 'skipped')
                            }
                            className="min-h-[60px] rounded-2xl border-2 border-red-200 bg-white text-red-700 text-lg font-bold cursor-pointer"
                          >
                            {t.actions.skip}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Member Self-Controlled Consent & Revoke Panel */}
              {myMemberRecord && activeSession?.role === 'family_member' && (
                <section className="rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
                  <h3 className="text-lg font-bold text-[#0e3a20]">{t.labels.consentTitle}</h3>
                  <div className="space-y-3">
                    {([
                      { key: 'shareScheduleWithOwner', label: t.labels.shareSchedule },
                      { key: 'shareAdherenceReports', label: t.labels.shareReports },
                      { key: 'missedDoseAlertsToCaregivers', label: t.labels.missedAlerts },
                    ] as const).map((row) => (
                      <label key={row.key} className="flex items-center justify-between gap-4 py-2 border-b border-[#dce6df] last:border-b-0">
                        <span className="text-base text-[#112217]">{row.label}</span>
                        <input
                          type="checkbox"
                          checked={myMemberRecord.consent[row.key]}
                          onChange={(e) =>
                            handleConsentUpdate(myMemberRecord.id, {
                              ...myMemberRecord.consent,
                              [row.key]: e.target.checked,
                            })
                          }
                          className="w-6 h-6 accent-[#15803d] shrink-0"
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevoke(myMemberRecord.id)}
                    className="min-h-[50px] px-5 rounded-xl bg-red-600 text-white text-sm font-bold cursor-pointer"
                  >
                    {t.actions.revokeAccess}
                  </button>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ADD & INVITE MEMBER + OTP VERIFICATION */}
      {tab === 'invite' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSendInvite} className="rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#0e3a20]">{t.actions.addMember}</h2>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-[#4b6353] mb-1">{t.labels.name}</label>
                <input
                  required
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-base"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#4b6353] mb-1">{t.labels.relationship}</label>
                <input
                  required
                  value={invRel}
                  onChange={(e) => setInvRel(e.target.value)}
                  placeholder="Mother, Father, Spouse..."
                  className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-base"
                />
              </div>
              <div>
                <label htmlFor="family-invite-email" className="block text-sm font-medium text-[#4b6353] mb-1">{t.labels.email}</label>
                <input
                  id="family-invite-email"
                  required
                  type="email"
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-base"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#4b6353] mb-1">{t.labels.role}</label>
                  <select
                    value={invRole}
                    onChange={(e) => setInvRole(e.target.value as Exclude<FamilyRole, 'owner'>)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  >
                    <option value="family_member">{t.roles.family_member}</option>
                    <option value="caregiver">{t.roles.caregiver}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#4b6353] mb-1">Language</label>
                  <select
                    value={invLang}
                    onChange={(e) => setInvLang(e.target.value as Language)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  >
                    <option value="en">English</option>
                    <option value="gu">ગુજરાતી</option>
                    <option value="hi">हिन्दी</option>
                  </select>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={sendingInvite}
              className="w-full min-h-[52px] rounded-xl bg-[#15803d] text-white text-base font-bold hover:bg-[#166534] cursor-pointer"
            >
              {sendingInvite ? 'Sending...' : t.actions.sendInvite}
            </button>

            {invResult && (
              <div className="rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 p-4 space-y-1.5 text-sm text-[#0e3a20]">
                <p className="font-bold">Invitation created for {invResult.name}</p>
                <p className={invResult.emailSent ? 'text-[#15803d]' : 'text-amber-900'}>
                  {invResult.emailSent
                    ? 'They got an email with a link. They open it and ask for their own 6-digit code to join.'
                    : 'The email was not confirmed as sent. On the dashboard, choose "Send invitation again" in a minute.'}
                </p>
              </div>
            )}
          </form>

          {/* Accept Invite & Verify OTP */}
          <form onSubmit={handleVerifyOtp} className="rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#0e3a20]">Accept Invite & Verify Email Code</h2>
            <p className="text-sm text-[#4b6353]">
              The invited family member does this on their own phone: they ask for a code by email, enter it, and choose what to share.
            </p>
            <div className="space-y-3">
              <div>
                <label htmlFor="family-code-email" className="block text-sm font-medium text-[#4b6353] mb-1">{t.labels.email}</label>
                <div className="flex gap-2">
                  <input
                    id="family-code-email"
                    required
                    type="email"
                    value={otpEmail}
                    onChange={(e) => setOtpEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="flex-1 min-w-0 min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-base"
                  />
                  <button
                    type="button"
                    onClick={handleRequestOtp}
                    disabled={codeCooldown.left > 0}
                    className="min-h-[48px] px-4 rounded-xl border border-[#dce6df] bg-white text-xs font-bold text-[#15803d] disabled:opacity-50 cursor-pointer"
                  >
                    {t.actions.sendCode}{codeCooldown.left > 0 ? ` (${codeCooldown.left})` : ''}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#4b6353] mb-1">{t.labels.enterOtp}</label>
                <input
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full min-h-[50px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-xl font-bold tracking-widest tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#4b6353] mb-1">Device Name</label>
                <input
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  placeholder="e.g., Father’s Android Phone"
                  className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-base"
                />
              </div>
              {CONSENT_ROWS.map((row) => (
                <label key={row.key} className="flex items-center gap-2 text-sm text-[#112217]">
                  <input
                    type="checkbox"
                    checked={joinConsent[row.key]}
                    onChange={(e) => setJoinConsent({ ...joinConsent, [row.key]: e.target.checked })}
                    className="w-5 h-5 accent-[#15803d]"
                  />
                  <span>{t.labels[row.label]}</span>
                </label>
              ))}
            </div>
            <RememberMe checked={remember} onChange={setRemember} language={language} />
            <button
              type="submit"
              disabled={verifyingOtp || otpCode.length !== 6}
              className="w-full min-h-[52px] rounded-xl bg-[#0e3a20] text-white text-base font-bold disabled:opacity-50 cursor-pointer"
            >
              {verifyingOtp ? 'Verifying...' : t.actions.verifyOtp}
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: INDIVIDUAL MEDICINES */}
      {tab === 'medicines' && overview && (
        <div className="space-y-6">
          <div className="rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 px-4 py-3 text-sm text-[#0e3a20] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#15803d] shrink-0" />
            <span>{t.labels.aiSafetyNote}</span>
          </div>

          {overview.session.role !== 'caregiver' && (
            <form onSubmit={handleSaveMedicine} className="rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[#0e3a20]">
                  {editingMedId ? t.actions.edit : t.actions.addMedicine}
                </h2>
                {editingMedId && (
                  <button
                    type="button"
                    onClick={resetMedForm}
                    className="text-xs font-semibold text-[#4b6353] underline cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">Family Member</label>
                  <select
                    required
                    value={selectedMemberId}
                    onChange={(e) => setSelectedMemberId(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  >
                    <option value="">Select member...</option>
                    {overview.members
                      .filter((m) => m.hasConsentToManage)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.relationship})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.medName}</label>
                  <input
                    required
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.strength}</label>
                  <input
                    value={medStrength}
                    onChange={(e) => setMedStrength(e.target.value)}
                    placeholder="500 mg"
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.type}</label>
                  <select
                    value={medType}
                    onChange={(e) => setMedType(e.target.value as MedicineFormType)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm capitalize"
                  >
                    {MED_TYPES.map((mt) => (
                      <option key={mt} value={mt}>
                        {mt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.dose}</label>
                  <input
                    required
                    value={medDose}
                    placeholder="1 tablet"
                    onChange={(e) => setMedDose(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.foodTiming}</label>
                  <select
                    value={foodTiming}
                    onChange={(e) => setFoodTiming(e.target.value as typeof foodTiming)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  >
                    <option value="before_food">{t.labels.beforeFood}</option>
                    <option value="after_food">{t.labels.afterFood}</option>
                    <option value="with_food">{t.labels.withFood}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.startDate}</label>
                  <input
                    required
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.endDate}</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.doctor}</label>
                  <input
                    value={doctor}
                    onChange={(e) => setDoctor(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4b6353] mb-2">{t.labels.reminderTimes}</label>
                <div className="flex flex-wrap gap-2 mb-3">
                  {(['once', 'twice', 'thrice', 'four', 'custom'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setFreqPreset(p);
                        if (p !== 'custom') setReminderTimes(PRESET_TIMES[p]);
                      }}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                        freqPreset === p
                          ? 'bg-[#15803d] text-white border-[#15803d]'
                          : 'bg-white text-[#112217] border-[#dce6df]'
                      }`}
                    >
                      {p === 'once'
                        ? '1x/day'
                        : p === 'twice'
                          ? '2x/day'
                          : p === 'thrice'
                            ? '3x/day'
                            : p === 'four'
                              ? '4x/day'
                              : 'Custom'}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {reminderTimes.map((tm, idx) => (
                    <div key={idx} className="flex items-center gap-1">
                      <input
                        type="time"
                        value={tm}
                        onChange={(e) =>
                          setReminderTimes((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                        }
                        className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums"
                      />
                      {reminderTimes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setReminderTimes((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-red-600 cursor-pointer"
                          aria-label="Remove time"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  {reminderTimes.length < 8 && (
                    <button
                      type="button"
                      onClick={() => setReminderTimes((prev) => [...prev, '14:00'])}
                      className="min-h-[44px] px-3 rounded-xl border border-dashed border-[#15803d] text-xs font-semibold text-[#15803d] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Time
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4b6353] mb-1">{t.labels.instructions}</label>
                <input
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full min-h-[48px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingMed}
                className="min-h-[50px] px-6 rounded-xl bg-[#15803d] text-white text-sm font-bold hover:bg-[#166534] cursor-pointer"
              >
                {savingMed ? 'Saving...' : t.actions.saveMedicine}
              </button>
            </form>
          )}

          {/* Medicine List */}
          <div className="divide-y divide-[#dce6df] rounded-2xl bg-white border border-[#dce6df]">
            {overview.medicines.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#4b6353]">No family medicines added yet.</p>
            ) : (
              overview.medicines.map((med) => {
                const member = overview.members.find((m) => m.id === med.memberId);
                return (
                  <div key={med.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-base font-bold text-[#0e3a20]">
                        {med.name} {med.strength}{' '}
                        <span className="text-xs font-normal text-[#4b6353]">
                          · {member?.name || 'Member'}
                        </span>
                      </p>
                      <p className="text-sm text-[#4b6353]">
                        {med.prescribedDose} ({med.medicineType}) · {foodLabel(med.foodTiming)} ·{' '}
                        <span className="tabular-nums">{med.reminderTimes.join(', ')}</span>
                      </p>
                      <p className="text-xs text-[#4b6353]">
                        {med.startDate} → {med.endDate || 'Ongoing'}
                        {med.discontinued ? ' · Discontinued' : med.paused ? ' · Paused' : ''}
                      </p>
                    </div>
                    {overview.session.role !== 'caregiver' && !med.discontinued && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => startEditMed(med)}
                          className="min-h-[40px] px-3 rounded-lg border border-[#dce6df] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> {t.actions.edit}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleMed(med, { paused: !med.paused })}
                          className="min-h-[40px] px-3 rounded-lg border border-[#dce6df] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {med.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                          {med.paused ? t.actions.resume : t.actions.pause}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleMed(med, { discontinued: true })}
                          className="min-h-[40px] px-3 rounded-lg border border-red-200 text-red-700 text-xs font-semibold cursor-pointer"
                        >
                          {t.actions.discontinue}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 5: REPORTS, DELIVERY LOG & SECURITY STATUS */}
      {tab === 'reports' && overview && (
        <div className="space-y-6">
          {/* Security & Encryption Status */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white border border-[#dce6df] p-5 flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#15803d] shrink-0 mt-0.5" />
              <div className="text-sm space-y-1">
                <p className="font-bold text-[#0e3a20]">Encryption & Access Safeguards</p>
                <p className="text-[#4b6353]">
                  AES-256-GCM at rest:{' '}
                  <strong>
                    {overview.encryptionEnabled
                      ? 'Active'
                      : 'Preview mode (configure the encryption secret in server settings for encrypted storage)'}
                  </strong>
                </p>
                <p className="text-[#4b6353]">
                  Verification codes are hashed with salted scrypt, single-use, expire in 10 minutes, and lock after 5 tries.
                </p>
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#dce6df] p-5 flex items-start gap-3">
              <Smartphone className="w-5 h-5 text-[#15803d] shrink-0 mt-0.5" />
              <div className="text-sm space-y-1">
                <p className="font-bold text-[#0e3a20]">Cross-Device Delivery Mode</p>
                <p className="text-[#4b6353]">
                  Real-time device alerts use in-app Server-Sent Events + local PWA notifications (no SMS required).
                </p>
              </div>
            </div>
          </div>

          {/* Adherence Bar Chart */}
          <section className="rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#0e3a20]">Authorized Family Adherence Report</h2>
              <div className="flex gap-1.5">
                {(['weekly', 'monthly'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReportRange(r)}
                    className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      reportRange === r
                        ? 'bg-[#15803d] text-white border-[#15803d]'
                        : 'bg-[#f6faf7] text-[#4b6353] border-[#dce6df]'
                    }`}
                  >
                    {r === 'weekly' ? '7 Days' : '30 Days'}
                  </button>
                ))}
              </div>
            </div>
            {reportData && reportData.daily.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={reportData.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8f2ec" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#4b6353' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#4b6353' }} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="taken" fill="#15803d" name="Taken" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="missed" fill="#dc2626" name="Missed" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-[#4b6353] py-6 text-center">No adherence history yet.</p>
            )}

            {reportData && reportData.memberStats.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                {reportData.memberStats.map((ms) => (
                  <div key={ms.memberId} className="rounded-xl bg-[#f6faf7] border border-[#dce6df] p-4">
                    <p className="text-sm font-bold text-[#0e3a20]">{ms.name}</p>
                    <p className="text-xs text-[#4b6353]">{ms.relationship}</p>
                    <p className="mt-2 text-xl font-bold text-[#15803d] tabular-nums">{ms.adherence}%</p>
                    <p className="text-xs text-[#4b6353] tabular-nums">
                      Taken: {ms.taken} · Missed: {ms.missed} · Skipped: {ms.skipped}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Notification Delivery History */}
          <section className="rounded-2xl bg-white border border-[#dce6df] p-6 space-y-3">
            <h2 className="text-lg font-bold text-[#0e3a20]">{t.labels.deliveryHistory}</h2>
            {overview.deliveries.length === 0 ? (
              <p className="text-sm text-[#4b6353]">No notifications sent yet.</p>
            ) : (
              <div className="divide-y divide-[#dce6df] max-h-96 overflow-y-auto">
                {overview.deliveries.map((d) => (
                  <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-semibold text-[#0e3a20]">
                        {d.medicineName} ({d.prescribedDose})
                      </p>
                      <p className="text-xs text-[#4b6353]">
                        {d.recipientLabel} · {d.date} {d.scheduledTime} · {d.kind.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold uppercase ${
                        d.status === 'acknowledged' || d.status === 'delivered'
                          ? 'text-[#15803d]'
                          : d.status === 'blocked_no_consent' || d.status === 'missed'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {d.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
