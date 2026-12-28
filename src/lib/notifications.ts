import type {
  DietReminderSchedule,
  Language,
  MealReminderType,
  MedicineItem,
  NotificationPreferences,
  NotificationSound,
  WaterReminderConfig,
} from '../types';

export type ReminderChannel = 'medicine' | 'diet' | 'water';

export interface ActiveReminderAlert {
  key: string;
  channel: ReminderChannel;
  itemId: string;
  title: string;
  body: string;
  time: string; // HH:mm
  date: string; // YYYY-MM-DD
  slot?: 'morning' | 'afternoon' | 'evening' | 'night';
  isMissed?: boolean;
  firedAt: number;
}

export interface QueuedReminderAction {
  endpoint: string;
  body: Record<string, unknown>;
  createdAt: number;
}

const FIRED_KEY = 'svayu_fired_notifs_v1';
const CACHE_KEY = 'svayu_reminders_cache_v1';
const QUEUE_KEY = 'svayu_pending_actions_v1';

export const CHANNEL_VIBRATION: Record<ReminderChannel, number[]> = {
  medicine: [220, 100, 220, 100, 280],
  diet: [140, 80, 140],
  water: [80, 60, 80],
};

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
  'UTC',
];

export const MEAL_LABELS: Record<Language, Record<MealReminderType, string>> = {
  en: {
    early_water: 'Early Morning Water',
    breakfast: 'Breakfast',
    mid_morning: 'Mid-Morning Snack',
    lunch: 'Lunch',
    evening_snack: 'Evening Snack',
    dinner: 'Dinner',
    bedtime: 'Bedtime Nutrition',
  },
  gu: {
    early_water: 'સવારનું પાણી',
    breakfast: 'નાસ્તો (Breakfast)',
    mid_morning: 'સવારનો હળવો નાસ્તો',
    lunch: 'બપોરનું ભોજન',
    evening_snack: 'સાંજનો નાસ્તો',
    dinner: 'રાત્રિભોજન',
    bedtime: 'સૂતા પહેલા પોષણ',
  },
  hi: {
    early_water: 'सुबह का पानी',
    breakfast: 'नाश्ता',
    mid_morning: 'सुबह का हल्का नाश्ता',
    lunch: 'दोपहर का भोजन',
    evening_snack: 'शाम का नाश्ता',
    dinner: 'रात का भोजन',
    bedtime: 'सोने से पहले पोषण',
  },
};

export const NOTIF_TEXT: Record<
  Language,
  {
    medTitle: (name: string) => string;
    medBody: (dose: string, timing: string, time?: string, name?: string) => string;
    medMissedTitle: (name: string) => string;
    dietTitle: (label: string) => string;
    waterTitle: string;
    waterBody: (ml: number) => string;
    taken: string;
    completed: string;
    drank: string;
    snooze: (m: number) => string;
    skip: string;
    missedLabel: string;
    foodTiming: Record<'before_food' | 'after_food' | 'with_food', string>;
  }
> = {
  en: {
    medTitle: (name) => `Medicine Routine Alert: ${name}`,
    medBody: (dose, timing, time, name) =>
      time && name
        ? `According to your medicine routine, it is time to take ${name} (${dose}, ${timing}) at ${time}.`
        : time
          ? `According to your medicine routine, it is time to take ${dose} (${timing}) at ${time}.`
          : `According to your medicine routine, it is time to take ${dose} · ${timing}.`,
    medMissedTitle: (name) => `Missed Medicine Alert: ${name}`,
    dietTitle: (label) => `Diet Reminder: ${label}`,
    waterTitle: 'Water Reminder',
    waterBody: (ml) => `Time to drink 1 glass of water (${ml} ml). Stay hydrated!`,
    taken: 'Taken',
    completed: 'Completed',
    drank: 'Drank Water',
    snooze: (m) => `Snooze ${m}m`,
    skip: 'Skip',
    missedLabel: 'Pending / unanswered past scheduled time',
    foodTiming: {
      before_food: 'Before food',
      after_food: 'After food',
      with_food: 'With food',
    },
  },
  gu: {
    medTitle: (name) => `દવાના સમયપત્રકની સૂચના: ${name}`,
    medBody: (dose, timing, time, name) =>
      time && name
        ? `તમારા દવાના સમયપત્રક મુજબ, ${time} વાગ્યે ${name} (${dose}, ${timing}) લેવાનો સમય થયો છે.`
        : time
          ? `તમારા દવાના સમયપત્રક મુજબ, ${time} વાગ્યે ${dose} (${timing}) લેવાનો સમય થયો છે.`
          : `તમારા દવાના સમયપત્રક મુજબ, ${dose} · ${timing} લેવાનો સમય થયો છે.`,
    medMissedTitle: (name) => `દવા ચૂકી જવાની ચેતવણી: ${name}`,
    dietTitle: (label) => `ભોજન રિમાઇન્ડર: ${label}`,
    waterTitle: 'પાણી પીવાનું રિમાઇન્ડર',
    waterBody: (ml) => `1 ગ્લાસ પાણી (${ml} ml) પીવાનો સમય થયો છે.`,
    taken: 'લીધી',
    completed: 'પૂર્ણ',
    drank: 'પાણી પીધું',
    snooze: (m) => `${m} મિનિટ પછી`,
    skip: 'છોડો',
    missedLabel: 'સમય વીતી ગયો — હજુ નોંધાયું નથી',
    foodTiming: {
      before_food: 'જમ્યા પહેલા',
      after_food: 'જમ્યા પછી',
      with_food: 'જમતા સમયે',
    },
  },
  hi: {
    medTitle: (name) => `दवा रूटीन अलर्ट: ${name}`,
    medBody: (dose, timing, time, name) =>
      time && name
        ? `आपके दवा रूटीन के अनुसार, ${time} बजे ${name} (${dose}, ${timing}) लेने का समय हो गया है।`
        : time
          ? `आपके दवा रूटीन के अनुसार, ${time} बजे ${dose} (${timing}) लेने का समय हो गया है।`
          : `आपके दवा रूटीन के अनुसार, ${dose} · ${timing} लेने का समय हो गया है।`,
    medMissedTitle: (name) => `दवा छूटने की चेतावनी: ${name}`,
    dietTitle: (label) => `डाइट रिमाइंडर: ${label}`,
    waterTitle: 'पानी पीने का रिमाइंडर',
    waterBody: (ml) => `1 गिलास पानी (${ml} ml) पीने का समय हो गया है।`,
    taken: 'ली गई',
    completed: 'पूर्ण',
    drank: 'पानी पिया',
    snooze: (m) => `${m} मि बाद`,
    skip: 'छोड़ें',
    missedLabel: 'निर्धारित समय निकल गया — लंबित है',
    foodTiming: {
      before_food: 'खाने से पहले',
      after_food: 'खाने के बाद',
      with_food: 'खाने के साथ',
    },
  },
};

export function getNowInTimezone(tz: string): { date: string; hhmm: string; minutes: number } {
  const now = new Date();
  let safeTz = tz || 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: safeTz }).format(now);
  } catch {
    safeTz = 'Asia/Kolkata';
  }
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === 'hour')?.value || '0') % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value || '0');
  return {
    date,
    hhmm: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
    minutes: h * 60 + m,
  };
}

export function dayBefore(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function generateWaterSlots(cfg: WaterReminderConfig): string[] {
  const start = timeToMinutes(cfg.startTime || '07:00');
  const end = timeToMinutes(cfg.endTime || '22:00');
  const step = Math.max(15, Math.min(360, Number(cfg.intervalMinutes) || 90));
  if (end < start) return [];
  const slots: string[] = [];
  for (let m = start; m <= end && slots.length < 30; m += step) {
    const h = Math.floor(m / 60) % 24;
    const min = m % 60;
    slots.push(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  }
  return slots;
}

export function playChannelSound(sound: NotificationSound) {
  if (sound === 'silent' || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, dur: number, gainPeak = 0.12, type: OscillatorType = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.03);
    };

    if (sound === 'bell') {
      playTone(880, 0, 0.32, 0.13);
      playTone(659.25, 0.18, 0.45, 0.1);
    } else if (sound === 'chime') {
      playTone(523.25, 0, 0.25, 0.1);
      playTone(659.25, 0.12, 0.25, 0.1);
      playTone(783.99, 0.24, 0.4, 0.11);
    } else if (sound === 'drop') {
      playTone(440, 0, 0.18, 0.09);
      playTone(740, 0.09, 0.22, 0.11);
    } else {
      // gentle
      playTone(587.33, 0, 0.35, 0.08);
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Autoplay may be blocked before first gesture
  }
}

export interface NotificationPermissionReport {
  permission: NotificationPermission | 'unsupported';
  supported: boolean;
  isSecureContext: boolean;
  inIframe: boolean;
  swAvailable: boolean;
  guidance: string;
}

const VOICE_LOCALES: Record<Language, string> = {
  en: 'en-IN',
  gu: 'gu-IN',
  hi: 'hi-IN',
};

export function speakReminderVoice(
  text: string,
  language: Language
): { ok: boolean; error?: string } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return {
      ok: false,
      error: 'Voice reminders are not supported by this browser. Try Chrome on Android.',
    };
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const targetLocale = VOICE_LOCALES[language] || 'en-IN';
    utter.lang = targetLocale;
    utter.rate = 0.92;
    utter.volume = 1;
    const voices = window.speechSynthesis.getVoices();
    const match =
      voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(language));
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Could not play voice reminder. Tap anywhere on the screen once and retry.',
    };
  }
}

export function diagnoseNotificationPermission(): NotificationPermissionReport {
  if (typeof window === 'undefined') {
    return {
      permission: 'unsupported',
      supported: false,
      isSecureContext: false,
      inIframe: false,
      swAvailable: false,
      guidance: 'Notifications run only inside a browser or Android app.',
    };
  }

  const secure = Boolean(window.isSecureContext);
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  const swAvailable = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  const supported = 'Notification' in window;

  if (!secure) {
    return {
      permission: 'unsupported',
      supported: false,
      isSecureContext: false,
      inIframe,
      swAvailable,
      guidance: 'Android Chrome requires HTTPS (or localhost) to allow notifications.',
    };
  }
  if (!supported) {
    return {
      permission: 'unsupported',
      supported: false,
      isSecureContext: secure,
      inIframe,
      swAvailable,
      guidance: /iPhone|iPad|iPod/.test(navigator.userAgent)
        ? 'On iPhone and iPad, add Svayu to your Home Screen and open it from there to allow notifications.'
        : 'This WebView/browser does not expose system notifications. Install Svayu on Android Chrome for full alerts — in-app & voice reminders remain active.',
    };
  }

  const permission = Notification.permission;
  if (permission === 'granted') {
    return {
      permission,
      supported: true,
      isSecureContext: secure,
      inIframe,
      swAvailable,
      guidance: inIframe
        ? 'Notifications are granted, though embedded previews may suppress OS pop-ups. In-app & voice alerts remain active.'
        : 'Notifications are active on this device.',
    };
  }
  if (permission === 'denied') {
    return {
      permission,
      supported: true,
      isSecureContext: secure,
      inIframe,
      swAvailable,
      guidance:
        'Notifications are blocked. On Android Chrome, tap the lock/settings icon in the address bar → Permissions → Notifications → Allow.',
    };
  }
  return {
    permission,
    supported: true,
    isSecureContext: secure,
    inIframe,
    swAvailable,
    guidance: inIframe
      ? 'Tap Allow Notifications below. If preview blocks the prompt, open Svayu directly in Android Chrome.'
      : 'Tap Allow Notifications below so medicine alerts appear even when switching apps.',
  };
}

export async function requestNotificationPermissionDetailed(): Promise<NotificationPermissionReport> {
  const before = diagnoseNotificationPermission();
  if (!before.supported || before.permission === 'granted' || before.permission === 'denied') {
    return before;
  }
  try {
    await ensureReminderServiceWorker();
    await Notification.requestPermission();
    return diagnoseNotificationPermission();
  } catch {
    return {
      ...before,
      guidance:
        'Android blocked the permission prompt. Open Svayu in Chrome (not an embedded browser) and enable Notifications in Site settings.',
    };
  }
}

export function triggerVibration(channel: ReminderChannel, enabled: boolean) {
  if (!enabled || typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    navigator.vibrate(CHANNEL_VIBRATION[channel]);
  } catch {
    // ignore
  }
}

export function getFiredRegistry(): Record<string, number> {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    // Prune entries older than 3 days
    const cutoff = Date.now() - 3 * 86_400_000;
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && v >= cutoff) cleaned[k] = v;
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function hasNotificationFired(key: string): boolean {
  return Boolean(getFiredRegistry()[key]);
}

export function markNotificationFired(key: string) {
  try {
    const reg = getFiredRegistry();
    reg[key] = Date.now();
    localStorage.setItem(FIRED_KEY, JSON.stringify(reg));
  } catch {
    // ignore quota errors
  }
}

export function clearFiredKey(key: string) {
  try {
    const reg = getFiredRegistry();
    delete reg[key];
    localStorage.setItem(FIRED_KEY, JSON.stringify(reg));
  } catch {
    // ignore
  }
}

export function clearFiredKeysForItem(prefix: string) {
  try {
    const reg = getFiredRegistry();
    let changed = false;
    for (const k of Object.keys(reg)) {
      if (k.startsWith(prefix)) {
        delete reg[k];
        changed = true;
      }
    }
    if (changed) localStorage.setItem(FIRED_KEY, JSON.stringify(reg));
  } catch {
    // ignore
  }
}

export function cacheRemindersOffline(payload: {
  medicines: MedicineItem[];
  dietReminders: DietReminderSchedule[];
  waterConfig: WaterReminderConfig;
  prefs: NotificationPreferences;
}) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...payload, cachedAt: Date.now() }));
  } catch {
    // ignore
  }
}

export function getOfflineQueuedActions(): QueuedReminderAction[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedReminderAction[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAction(action: QueuedReminderAction) {
  try {
    const q = getOfflineQueuedActions();
    q.push(action);
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-100)));
  } catch {
    // ignore
  }
}

/** Removes only the given answers, so that one added in the meantime is not lost. */
export function removeOfflineQueuedActions(done: QueuedReminderAction[]) {
  try {
    const gone = new Set(done.map((item) => JSON.stringify(item)));
    const left = getOfflineQueuedActions().filter((item) => !gone.has(JSON.stringify(item)));
    localStorage.setItem(QUEUE_KEY, JSON.stringify(left));
  } catch {
    // ignore
  }
}

export async function ensureReminderServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return await navigator.serviceWorker.register('/reminder-sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

export async function fireSmartNotification(opts: {
  alert: ActiveReminderAlert;
  prefs: NotificationPreferences;
  endpoint: string;
  bodyPayload: Record<string, unknown>;
}): Promise<{ ok: boolean; voicePlayed: boolean; error?: string }> {
  const { alert, prefs, endpoint, bodyPayload } = opts;
  const lang = prefs.language || 'en';
  const copy = NOTIF_TEXT[lang];

  // Play channel-specific sound, vibration & voice announcement when app is active
  const sound =
    alert.channel === 'medicine'
      ? prefs.medicineSound
      : alert.channel === 'diet'
        ? prefs.dietSound
        : prefs.waterSound;
  playChannelSound(sound);
  triggerVibration(alert.channel, prefs.vibrationEnabled);

  let voicePlayed = false;
  if (prefs.voiceEnabled !== false && sound !== 'silent') {
    const spokenText = alert.channel === 'medicine' ? alert.body : `${alert.title}. ${alert.body}`;
    const voiceRes = speakReminderVoice(spokenText, lang);
    voicePlayed = voiceRes.ok;
  }

  const diag = diagnoseNotificationPermission();
  if (!diag.supported) {
    return { ok: false, voicePlayed, error: diag.guidance };
  }
  if (diag.permission !== 'granted') {
    return { ok: false, voicePlayed, error: diag.guidance };
  }

  const actions =
    alert.channel === 'medicine'
      ? [
          { action: 'taken', title: copy.taken },
          { action: `snooze-${prefs.defaultSnoozeMinutes}`, title: copy.snooze(prefs.defaultSnoozeMinutes) },
          { action: 'skip', title: copy.skip },
        ]
      : alert.channel === 'diet'
        ? [
            { action: 'completed', title: copy.completed },
            { action: `snooze-${prefs.defaultSnoozeMinutes}`, title: copy.snooze(prefs.defaultSnoozeMinutes) },
            { action: 'skip', title: copy.skip },
          ]
        : [
            { action: 'completed', title: copy.drank },
            { action: `snooze-${prefs.defaultSnoozeMinutes}`, title: copy.snooze(prefs.defaultSnoozeMinutes) },
            { action: 'skip', title: copy.skip },
          ];

  const notifOptions: NotificationOptions & {
    actions?: Array<{ action: string; title: string }>;
    vibrate?: number[];
    renotify?: boolean;
    requireInteraction?: boolean;
  } = {
    body: alert.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: alert.key, // Deduplicates at OS level too
    renotify: false,
    requireInteraction: alert.channel === 'medicine',
    vibrate: prefs.vibrationEnabled ? CHANNEL_VIBRATION[alert.channel] : undefined,
    data: {
      url: '/',
      channel: alert.channel,
      itemId: alert.itemId,
      time: alert.time,
      date: alert.date,
      slot: alert.slot,
      endpoint,
      body: bodyPayload,
    },
    actions,
  };

  try {
    const reg = await ensureReminderServiceWorker();
    if (reg && 'showNotification' in reg) {
      // The server's push for this dose is already on screen, and its buttons also work with the app closed
      const shown = await reg.getNotifications({ tag: alert.key });
      if (shown.some((n) => n.data?.actionToken)) return { ok: true, voicePlayed };
      await reg.showNotification(alert.title, notifOptions);
      return { ok: true, voicePlayed };
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    new Notification(alert.title, {
      body: alert.body,
      icon: '/pwa-192x192.png',
      tag: alert.key,
    });
    return { ok: true, voicePlayed };
  } catch {
    return {
      ok: false,
      voicePlayed,
      error: 'Browser prevented displaying the notification pop-up. In-app & voice alerts are still shown.',
    };
  }
}
