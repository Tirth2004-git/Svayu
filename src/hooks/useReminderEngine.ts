import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch, canRetryLater } from '../lib/api';
import {
  type ActiveReminderAlert,
  cacheRemindersOffline,
  dayBefore,
  enqueueOfflineAction,
  ensureReminderServiceWorker,
  fireSmartNotification,
  generateWaterSlots,
  getNowInTimezone,
  getOfflineQueuedActions,
  hasNotificationFired,
  markNotificationFired,
  MEAL_LABELS,
  NOTIF_TEXT,
  removeOfflineQueuedActions,
  timeToMinutes,
} from '../lib/notifications';
import { syncPush } from '../lib/push';
import type { DashboardPayload } from '../types';

export function useReminderEngine(
  data: DashboardPayload,
  onRefresh: () => void,
  onMessage: (message: 'answerRejected' | 'savedOffline') => void
) {
  const [activeAlerts, setActiveAlerts] = useState<ActiveReminderAlert[]>([]);
  const dataRef = useRef(data);
  dataRef.current = data;
  const flushing = useRef(false);
  const checkRef = useRef<() => void>(() => {});

  // Register Service Worker & cache reminders for offline resilience
  useEffect(() => {
    ensureReminderServiceWorker().catch(() => {});
  }, []);

  // Keep this device's push subscription current, and move it to whoever signs in
  useEffect(() => {
    if (data.notificationPrefs.patientId) syncPush().catch(() => {});
  }, [data.notificationPrefs.patientId]);

  useEffect(() => {
    if (data.notificationPrefs) {
      cacheRemindersOffline({
        medicines: data.medicines,
        dietReminders: data.dietReminders,
        waterConfig: data.waterConfig,
        prefs: data.notificationPrefs,
      });
    }
  }, [data.medicines, data.dietReminders, data.waterConfig, data.notificationPrefs]);

  // Replay offline queued actions when back online
  const flushOfflineQueue = useCallback(async () => {
    const queue = getOfflineQueuedActions();
    // Without a signed-in patient there is nobody to save them for yet
    if (queue.length === 0 || !navigator.onLine || flushing.current || !data.notificationPrefs.patientId) return;
    flushing.current = true;
    const done: typeof queue = [];
    let rejected = false;
    for (const item of queue) {
      try {
        // With the time it was really given, so it cannot replace a newer answer from another device
        const answeredAt = new Date(item.createdAt).toISOString();
        await apiFetch(item.endpoint, { method: 'POST', body: JSON.stringify({ ...item.body, answeredAt }) });
        done.push(item);
      } catch (err) {
        if (canRetryLater(err)) continue;
        done.push(item);
        rejected = true;
      }
    }
    removeOfflineQueuedActions(done);
    flushing.current = false;
    if (rejected) onMessage('answerRejected');
    if (done.length > 0) onRefresh();
  }, [onRefresh, onMessage, data.notificationPrefs.patientId]);

  useEffect(() => {
    window.addEventListener('online', flushOfflineQueue);
    flushOfflineQueue();
    // The server can be away while this device is online, so the event alone is not enough
    const timer = window.setInterval(flushOfflineQueue, 60_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', flushOfflineQueue);
    };
  }, [flushOfflineQueue]);

  // Unified handler for Taken / Completed / Snooze / Skip actions (in-app OR OS notification)
  const performAction = useCallback(
    async (
      alert: Pick<ActiveReminderAlert, 'key' | 'channel' | 'itemId' | 'time' | 'date' | 'slot'>,
      action: 'taken' | 'completed' | 'missed' | 'skip' | 'snooze-5' | 'snooze-10' | 'snooze-15'
    ) => {
      const answeredAt = Date.now();
      let endpoint = '/api/medicines/log';
      let body: Record<string, unknown> = {};

      if (alert.channel === 'medicine') {
        endpoint = '/api/medicines/log';
        if (action === 'taken' || action === 'completed') {
          body = { medicineId: alert.itemId, slot: alert.slot, reminderTime: alert.time, date: alert.date, status: 'taken' };
        } else if (action === 'missed') {
          body = { medicineId: alert.itemId, slot: alert.slot, reminderTime: alert.time, date: alert.date, status: 'missed' };
        } else if (action === 'skip') {
          body = { medicineId: alert.itemId, slot: alert.slot, reminderTime: alert.time, date: alert.date, status: 'skipped_instructed' };
        } else {
          const mins = Number(action.split('-')[1]) || 10;
          body = {
            medicineId: alert.itemId,
            slot: alert.slot,
            reminderTime: alert.time,
            date: alert.date,
            status: 'delayed',
            snoozeMinutes: mins,
            snoozedUntil: new Date(Date.now() + mins * 60_000).toISOString(),
          };
        }
      } else if (alert.channel === 'diet') {
        endpoint = '/api/reminders/diet/log';
        if (action === 'completed' || action === 'taken') {
          body = { reminderId: alert.itemId, date: alert.date, status: 'completed' };
        } else if (action === 'missed') {
          body = { reminderId: alert.itemId, date: alert.date, status: 'missed' };
        } else if (action === 'skip') {
          body = { reminderId: alert.itemId, date: alert.date, status: 'skipped' };
        } else {
          const mins = Number(action.split('-')[1]) || 10;
          body = {
            reminderId: alert.itemId,
            date: alert.date,
            status: 'snoozed',
            snoozeMinutes: mins,
            snoozedUntil: new Date(Date.now() + mins * 60_000).toISOString(),
          };
        }
      } else {
        endpoint = '/api/reminders/water/log';
        if (action === 'completed' || action === 'taken') {
          body = { scheduledTime: alert.time, date: alert.date, status: 'completed' };
        } else if (action === 'missed') {
          body = { scheduledTime: alert.time, date: alert.date, status: 'missed' };
        } else if (action === 'skip') {
          body = { scheduledTime: alert.time, date: alert.date, status: 'skipped' };
        } else {
          const mins = Number(action.split('-')[1]) || 10;
          body = {
            scheduledTime: alert.time,
            date: alert.date,
            status: 'snoozed',
            snoozeMinutes: mins,
          };
        }
      }

      setActiveAlerts((prev) => prev.filter((a) => a.key !== alert.key));

      try {
        await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body) });
        onRefresh();
      } catch (err) {
        if (canRetryLater(err)) {
          enqueueOfflineAction({ endpoint, body, createdAt: answeredAt });
          onMessage('savedOffline');
        } else {
          onMessage('answerRejected');
          onRefresh();
        }
      }
    },
    [onRefresh, onMessage]
  );

  // Listen to Service Worker notification clicks (BroadcastChannel + SW message)
  useEffect(() => {
    const handlePayload = (payload: {
      type?: string;
      action?: string;
      data?: {
        channel?: 'medicine' | 'diet' | 'water';
        itemId?: string;
        time?: string;
        date?: string;
        slot?: 'morning' | 'afternoon' | 'evening' | 'night';
      };
    }) => {
      if (payload?.type === 'SVAYU_REMINDER_SAVED') {
        const saved = payload.data;
        setActiveAlerts((prev) =>
          prev.filter((a) => a.itemId !== saved?.itemId || a.date !== saved?.date || a.time !== saved?.time)
        );
        onRefresh();
        return;
      }
      if (payload?.type !== 'SVAYU_REMINDER_ACTION' || !payload.data?.channel || !payload.action) return;
      if (payload.action === 'open') return;
      const validActions = ['taken', 'completed', 'skip', 'snooze-5', 'snooze-10', 'snooze-15'];
      if (!validActions.includes(payload.action)) return;
      performAction(
        {
          key: `${payload.data.channel}:${payload.data.itemId}:${payload.data.date}:${payload.data.time}`,
          channel: payload.data.channel,
          itemId: payload.data.itemId || '',
          time: payload.data.time || '',
          date: payload.data.date || '',
          slot: payload.data.slot,
        },
        payload.action as 'taken' | 'completed' | 'skip' | 'snooze-5' | 'snooze-10' | 'snooze-15'
      );
    };

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('svayu-reminder-actions');
      bc.onmessage = (e) => handlePayload(e.data);
    }

    const onSwMessage = (e: MessageEvent) => handlePayload(e.data);
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    return () => {
      bc?.close();
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [performAction, onRefresh]);

  // Scheduler loop (every 20 seconds): check medicine, diet, water, snoozes & missed alerts
  useEffect(() => {
    const checkReminders = () => {
      const current = dataRef.current;
      const prefs = current.notificationPrefs;
      if (!prefs) return;

      const lang = prefs.language || 'en';
      const copy = NOTIF_TEXT[lang];
      const now = getNowInTimezone(prefs.timezone);
      const nowMs = Date.now();
      const missedAfter = prefs.missedAlertAfterMinutes || 30;

      const triggerAlert = (
        alert: ActiveReminderAlert,
        endpoint: string,
        bodyPayload: Record<string, unknown>
      ) => {
        if (hasNotificationFired(alert.key)) return;
        markNotificationFired(alert.key);
        setActiveAlerts((prev) => (prev.some((x) => x.key === alert.key) ? prev : [alert, ...prev.slice(0, 4)]));
        fireSmartNotification({ alert, prefs, endpoint, bodyPayload }).catch(() => {});
      };

      // 1. Medicine Reminders
      if (prefs.medicineChannelEnabled) {
        const today = { date: now.date, minutes: now.minutes };
        const yesterday = { date: dayBefore(now.date), minutes: now.minutes + 24 * 60 };
        for (const med of current.medicines) {
          if (med.discontinued || med.paused || med.enabled === false) continue;
          const times = med.reminderTimes && med.reminderTimes.length > 0 ? med.reminderTimes : ['08:00'];
          // A late-evening dose still counts after midnight, so yesterday's doses are looked at too
          const doses = [today, yesterday].flatMap((day) => times.map((hhmm) => ({ day, hhmm })));
          for (const { day, hhmm } of doses) {
            if (med.startDate && day.date < med.startDate) continue;
            if (med.endDate && day.date > med.endDate) continue;
            const diff = day.minutes - timeToMinutes(hhmm);
            // Yesterday's dose of a medicine that was only added after it
            if (day === yesterday && Date.parse(med.createdAt) > nowMs - diff * 60_000) continue;
            const log = current.medicationLogs.find(
              (l) => l.medicineId === med.id && l.date === day.date && l.reminderTime === hhmm
            );

            const medDisplayName = `${med.name} ${med.strength}`.trim();

            // Snoozed dose due now
            if (log?.status === 'delayed' && log.snoozedUntil && new Date(log.snoozedUntil).getTime() <= nowMs) {
              const snoozeKey = `medicine:${med.id}:${day.date}:${hhmm}:snooze:${log.snoozedUntil}`;
              triggerAlert(
                {
                  key: snoozeKey,
                  channel: 'medicine',
                  itemId: med.id,
                  title: copy.medTitle(medDisplayName),
                  body: copy.medBody(med.prescribedDose, copy.foodTiming[med.foodTiming], hhmm, medDisplayName),
                  time: hhmm,
                  date: day.date,
                  slot: log.slot,
                  firedAt: nowMs,
                },
                '/api/medicines/log',
                { medicineId: med.id, slot: log.slot, reminderTime: hhmm, date: day.date }
              );
              continue;
            }

            if (log && ['taken', 'skipped_instructed', 'missed'].includes(log.status)) continue;
            if (log?.status === 'delayed') continue;

            // Due window (cover the full 0..missedAfter range so late app opens never miss alerts)
            if (diff >= 0 && diff < missedAfter) {
              const key = `medicine:${med.id}:${day.date}:${hhmm}`;
              const slot =
                Number(hhmm.split(':')[0]) < 12
                  ? 'morning'
                  : Number(hhmm.split(':')[0]) < 17
                    ? 'afternoon'
                    : Number(hhmm.split(':')[0]) < 21
                      ? 'evening'
                      : 'night';
              triggerAlert(
                {
                  key,
                  channel: 'medicine',
                  itemId: med.id,
                  title: copy.medTitle(medDisplayName),
                  body: copy.medBody(med.prescribedDose, copy.foodTiming[med.foodTiming], hhmm, medDisplayName),
                  time: hhmm,
                  date: day.date,
                  slot,
                  firedAt: nowMs,
                },
                '/api/medicines/log',
                { medicineId: med.id, slot, reminderTime: hhmm, date: day.date }
              );
            } else if (diff >= missedAfter && diff <= missedAfter + 120 && !log) {
              // Auto-alert missed/pending dose once
              const missedKey = `medicine:${med.id}:${day.date}:${hhmm}:missed`;
              const slot =
                Number(hhmm.split(':')[0]) < 12
                  ? 'morning'
                  : Number(hhmm.split(':')[0]) < 17
                    ? 'afternoon'
                    : Number(hhmm.split(':')[0]) < 21
                      ? 'evening'
                      : 'night';
              triggerAlert(
                {
                  key: missedKey,
                  channel: 'medicine',
                  itemId: med.id,
                  title: copy.medMissedTitle(medDisplayName),
                  body: `${copy.medBody(med.prescribedDose, copy.foodTiming[med.foodTiming], hhmm, medDisplayName)} (${copy.missedLabel})`,
                  time: hhmm,
                  date: day.date,
                  slot,
                  isMissed: true,
                  firedAt: nowMs,
                },
                '/api/medicines/log',
                { medicineId: med.id, slot, reminderTime: hhmm, date: day.date }
              );
              // Record pending in backend silently so dashboard reflects unanswered dose
              apiFetch('/api/medicines/log', {
                method: 'POST',
                body: JSON.stringify({
                  medicineId: med.id,
                  slot,
                  reminderTime: hhmm,
                  date: day.date,
                  status: 'pending',
                }),
              })
                .then(() => onRefresh())
                .catch(() => {});
            }
          }
        }
      }

      // 2. Diet & Meal Reminders
      if (prefs.dietChannelEnabled) {
        for (const rem of current.dietReminders) {
          if (!rem.enabled) continue;
          const schedMins = timeToMinutes(rem.time);
          const diff = now.minutes - schedMins;
          const log = current.dietReminderLogs.find((l) => l.reminderId === rem.id && l.date === now.date);
          const localizedLabel = MEAL_LABELS[lang]?.[rem.mealType] || rem.label;

          if (log?.status === 'snoozed' && log.snoozedUntil && new Date(log.snoozedUntil).getTime() <= nowMs) {
            triggerAlert(
              {
                key: `diet:${rem.id}:${now.date}:${rem.time}:snooze:${log.snoozedUntil}`,
                channel: 'diet',
                itemId: rem.id,
                title: copy.dietTitle(localizedLabel),
                body: rem.recommendedFood || localizedLabel,
                time: rem.time,
                date: now.date,
                firedAt: nowMs,
              },
              '/api/reminders/diet/log',
              { reminderId: rem.id, date: now.date }
            );
            continue;
          }

          if (log && ['completed', 'skipped', 'missed', 'snoozed'].includes(log.status)) continue;

          if (diff >= 0 && diff < missedAfter) {
            triggerAlert(
              {
                key: `diet:${rem.id}:${now.date}:${rem.time}`,
                channel: 'diet',
                itemId: rem.id,
                title: copy.dietTitle(localizedLabel),
                body: rem.recommendedFood || localizedLabel,
                time: rem.time,
                date: now.date,
                firedAt: nowMs,
              },
              '/api/reminders/diet/log',
              { reminderId: rem.id, date: now.date }
            );
          }
        }
      }

      // 3. Water Interval Reminders
      if (prefs.waterChannelEnabled && current.waterConfig?.enabled) {
        const slots = generateWaterSlots(current.waterConfig);
        for (const hhmm of slots) {
          const schedMins = timeToMinutes(hhmm);
          const diff = now.minutes - schedMins;
          const log = current.waterLogs.find((l) => l.date === now.date && l.scheduledTime === hhmm);

          if (log?.status === 'snoozed' && log.snoozedUntil && new Date(log.snoozedUntil).getTime() <= nowMs) {
            triggerAlert(
              {
                key: `water:${hhmm}:${now.date}:snooze:${log.snoozedUntil}`,
                channel: 'water',
                itemId: `water-${hhmm}`,
                title: copy.waterTitle,
                body: copy.waterBody(current.waterConfig.glassMl),
                time: hhmm,
                date: now.date,
                firedAt: nowMs,
              },
              '/api/reminders/water/log',
              { scheduledTime: hhmm, date: now.date }
            );
            continue;
          }

          if (log && ['completed', 'skipped', 'missed', 'snoozed'].includes(log.status)) continue;

          if (diff >= 0 && diff <= 15) {
            triggerAlert(
              {
                key: `water:${hhmm}:${now.date}`,
                channel: 'water',
                itemId: `water-${hhmm}`,
                title: copy.waterTitle,
                body: copy.waterBody(current.waterConfig.glassMl),
                time: hhmm,
                date: now.date,
                firedAt: nowMs,
              },
              '/api/reminders/water/log',
              { scheduledTime: hhmm, date: now.date }
            );
          }
        }
      }
    };

    checkRef.current = checkReminders;
    checkReminders();

    // Precision timeout aligned to the next exact minute boundary so alerts fire right on time
    let minuteTimeout: number | undefined;
    const scheduleNextMinute = () => {
      const msUntilNextMinute = 60_000 - (Date.now() % 60_000) + 250;
      minuteTimeout = window.setTimeout(() => {
        checkReminders();
        scheduleNextMinute();
      }, msUntilNextMinute);
    };
    scheduleNextMinute();

    const timer = window.setInterval(checkReminders, 15_000);
    const onWake = () => {
      if (document.visibilityState === 'visible') checkReminders();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      if (minuteTimeout !== undefined) window.clearTimeout(minuteTimeout);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [onRefresh]);

  // Immediately re-evaluate whenever schedules or preferences update (e.g., after adding a medicine from Symptom Check)
  useEffect(() => {
    checkRef.current();
  }, [data.medicines, data.dietReminders, data.waterConfig, data.notificationPrefs]);

  const dismissAlert = useCallback((key: string) => {
    setActiveAlerts((prev) => prev.filter((a) => a.key !== key));
  }, []);

  return {
    activeAlerts,
    performAction,
    dismissAlert,
  };
}
