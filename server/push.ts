/**
 * Medicine reminders sent by the server with Web Push, so they arrive while the app is closed.
 * Never import this file from frontend code (src/).
 */
import crypto from 'crypto';
import express from 'express';
import { sendNotification, setVapidDetails, WebPushError } from 'web-push';
import { z } from 'zod';
import { CHANNEL_VIBRATION, NOTIF_TEXT, timeToMinutes } from '../src/lib/notifications.ts';
import {
  ConflictError,
  endpointLookup,
  findRecords,
  load,
  loadForPatient,
  recordId,
  RECORDS,
} from './repositories/records.ts';
import { defaultNotificationPrefs } from './services/patientDefaults.ts';
import type {
  Language,
  MedicationLog,
  MedicineItem,
  NotificationPreferences,
  PushDeliveryRecord,
  PushSubscriptionRecord,
  StoreData,
} from './types.ts';
import { route } from './utils/http.ts';
import { makeId } from './utils/ids.ts';
import { errorFields, logger } from './utils/logger.ts';

const TICK_MS = 15_000;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MISSED_ALERT_MINUTES = 120;
const ACTION_TOKEN_TTL_MS = DAY_MS;
const DELIVERY_RETENTION_MS = 3 * DAY_MS;
const MAX_DEVICES_PER_PATIENT = 10;
const SEND_CONCURRENCY = 20;
const PATIENTS_AT_ONCE = 100;
const TEST_DELAY_MS = 10_000;

// The server posts to the address a browser supplies, so only known push services are accepted.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^jmt17\.google\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

export type PushSender = (
  subscription: Pick<PushSubscriptionRecord, 'endpoint' | 'keys'>,
  payload: string,
  options: { TTL: number; topic?: string },
) => Promise<void>;

type DoseKind = 'due' | 'snoozed' | 'missed';

export interface DueDose {
  key: string;
  kind: DoseKind;
  medicine: MedicineItem;
  slot: MedicationLog['slot'];
  time: string;
  date: string;
  dueAt: number;
  expiresAt: number;
}

// ---------- Settings ----------
export function getPushConfig(): { configured: boolean; publicKey?: string; reason?: string } {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const subject = process.env.VAPID_SUBJECT?.trim() || '';
  if (!publicKey || !privateKey || !subject) {
    return { configured: false, reason: 'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must all be set.' };
  }
  try {
    setVapidDetails(subject, publicKey, privateKey);
    return { configured: true, publicKey };
  } catch (err) {
    return { configured: false, reason: err instanceof Error ? err.message : 'Invalid VAPID settings.' };
  }
}

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      PUSH_HOSTS.some((re) => re.test(url.hostname))
    );
  } catch {
    return false;
  }
}

const sendWithWebPush: PushSender = async (subscription, payload, options) => {
  await sendNotification({ endpoint: subscription.endpoint, keys: subscription.keys }, payload, {
    TTL: options.TTL,
    topic: options.topic,
    urgency: 'high',
    timeout: 10_000,
  });
};

// ---------- Which doses need a reminder now ----------
function localTime(timezone: string, nowMs: number): { date: string; minutes: number } {
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(nowMs);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timezone);
  } catch {
    parts = format('Asia/Kolkata');
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function previousDate(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
}

function slotFor(hhmm: string): MedicationLog['slot'] {
  const hour = Number(hhmm.split(':')[0]);
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  if (hour < 21) return 'evening';
  return 'night';
}

/** Mirrors the medicine rules in src/hooks/useReminderEngine.ts, and shares its keys so alerts do not stack up. */
export function findDueDoses(
  store: Pick<StoreData, 'medicines' | 'medicationLogs'>,
  patientId: string,
  prefs: NotificationPreferences,
  nowMs: number,
): DueDose[] {
  if (!prefs.medicineChannelEnabled) return [];
  const missedAfter = prefs.missedAlertAfterMinutes || 30;
  const now = localTime(prefs.timezone, nowMs);
  // Yesterday is included so that a late-evening dose is still followed up after midnight.
  const days = [
    { date: now.date, minutes: now.minutes },
    { date: previousDate(now.date), minutes: now.minutes + 1440 },
  ];
  const minuteStart = Math.floor(nowMs / MINUTE_MS) * MINUTE_MS;
  const doses: DueDose[] = [];

  for (const medicine of store.medicines) {
    if (medicine.patientId !== patientId) continue;
    if (medicine.discontinued || medicine.paused || medicine.enabled === false) continue;
    const times = medicine.reminderTimes?.length ? medicine.reminderTimes : ['08:00'];

    for (const { date, minutes } of days) {
      if (medicine.startDate && date < medicine.startDate) continue;
      if (medicine.endDate && date > medicine.endDate) continue;

      for (const time of times) {
        const log = store.medicationLogs.find(
          (l) =>
            l.patientId === patientId && l.medicineId === medicine.id && l.date === date && l.reminderTime === time,
        );
        const base = { medicine, time, date, slot: log?.slot || slotFor(time) };
        const key = `medicine:${medicine.id}:${date}:${time}`;

        if (log?.status === 'delayed') {
          const until = log.snoozedUntil ? Date.parse(log.snoozedUntil) : NaN;
          const expiresAt = until + missedAfter * MINUTE_MS;
          if (until <= nowMs && nowMs < expiresAt) {
            doses.push({ ...base, key: `${key}:snooze:${log.snoozedUntil}`, kind: 'snoozed', dueAt: until, expiresAt });
          }
          continue;
        }
        if (log && log.status !== 'pending') continue;

        const late = minutes - timeToMinutes(time);
        const dueAt = minuteStart - late * MINUTE_MS;
        if (late >= 0 && late < missedAfter) {
          doses.push({ ...base, key, kind: 'due', dueAt, expiresAt: dueAt + missedAfter * MINUTE_MS });
        } else if (late >= missedAfter && late <= missedAfter + MISSED_ALERT_MINUTES && !log) {
          doses.push({
            ...base,
            key: `${key}:missed`,
            kind: 'missed',
            dueAt,
            expiresAt: dueAt + (missedAfter + MISSED_ALERT_MINUTES) * MINUTE_MS,
          });
        }
      }
    }
  }
  return doses;
}

function buildPayload(dose: DueDose, prefs: NotificationPreferences, actionToken: string): string {
  const copy = NOTIF_TEXT[prefs.language] || NOTIF_TEXT.en;
  const { medicine } = dose;
  const name = `${medicine.name} ${medicine.strength}`.trim();
  const body = copy.medBody(medicine.prescribedDose, copy.foodTiming[medicine.foodTiming], dose.time, name);
  const missed = dose.kind === 'missed';
  return JSON.stringify({
    title: missed ? copy.medMissedTitle(name) : copy.medTitle(name),
    options: {
      body: missed ? `${body} (${copy.missedLabel})` : body,
      tag: dose.key,
      requireInteraction: true,
      vibrate: prefs.vibrationEnabled ? CHANNEL_VIBRATION.medicine : undefined,
      actions: [
        { action: 'taken', title: copy.taken },
        { action: `snooze-${prefs.defaultSnoozeMinutes}`, title: copy.snooze(prefs.defaultSnoozeMinutes) },
        { action: 'skip', title: copy.skip },
      ],
      data: {
        url: '/',
        channel: 'medicine',
        itemId: medicine.id,
        time: dose.time,
        date: dose.date,
        slot: dose.slot,
        actionToken,
        saveFailedText: SAVE_FAILED_TEXT[prefs.language] || SAVE_FAILED_TEXT.en,
      },
    },
  });
}

const SAVE_FAILED_TEXT: Record<Language, string> = {
  en: 'Your answer was not saved. Open Svayu to record this dose.',
  gu: 'તમારો જવાબ સેવ થયો નથી. આ ડોઝ નોંધવા માટે Svayu ખોલો.',
  hi: 'आपका जवाब सेव नहीं हुआ। यह खुराक दर्ज करने के लिए Svayu खोलें।',
};

// ---------- Sending ----------
const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('base64url');

function handleSendError(err: unknown, delivery: PushDeliveryRecord, nowMs: number): 'gone' | 'kept' {
  const status = err instanceof WebPushError ? err.statusCode : 0;
  if (status === 404 || status === 410) return 'gone';
  // Never log the endpoint or the message: the endpoint is a secret and the message is health data.
  logger.warn('push_not_accepted', { httpStatus: status || undefined, attempt: delivery.attempts });
  if (status === 400 || status === 413) {
    delivery.status = 'failed';
  } else {
    delivery.nextAttemptAt = nowMs + Math.min(5 * MINUTE_MS, 15_000 * 2 ** delivery.attempts);
  }
  return 'kept';
}

/** Sends every reminder that is due and not yet sent. Returns how many a push service accepted. */
export async function runPushTick(nowMs = Date.now(), send: PushSender = sendWithWebPush): Promise<number> {
  const patientIds: string[] = await RECORDS.pushSubscriptions.model.collection.distinct('patientId');
  let sent = 0;
  for (let i = 0; i < patientIds.length; i += PATIENTS_AT_ONCE) {
    try {
      sent += await sendDueReminders(patientIds.slice(i, i + PATIENTS_AT_ONCE), nowMs, send);
    } catch (err) {
      // Another server is already sending these, or a device changed. The next tick looks again.
      if (!(err instanceof ConflictError)) throw err;
    }
  }
  return sent;
}

async function sendDueReminders(patientIds: string[], nowMs: number, send: PushSender): Promise<number> {
  const ofPatients = { patientId: { $in: patientIds } };
  const [subscriptions, prefsList, medicines, medicationLogs, store] = await Promise.all([
    findRecords('pushSubscriptions', ofPatients),
    findRecords('notificationPrefs', ofPatients),
    findRecords('medicines', ofPatients),
    findRecords('medicationLogs', { ...ofPatients, date: { $gte: previousDate(previousDate(isoDate(nowMs))) } }),
    load({ pushDeliveries: { where: { ...ofPatients, createdAt: { $gt: nowMs - DELIVERY_RETENTION_MS } } } }),
  ]);
  const deliveries = store.pushDeliveries;
  const jobs: Array<{
    subscription: PushSubscriptionRecord;
    delivery: PushDeliveryRecord;
    dose: DueDose;
    payload: string;
  }> = [];
  const byKey = new Map(deliveries.map((d) => [`${d.subscriptionId}|${d.key}`, d]));

  for (const patientId of patientIds) {
    const prefs = prefsList.find((p) => p.patientId === patientId) || defaultNotificationPrefs(patientId);
    const doses = findDueDoses({ medicines, medicationLogs }, patientId, prefs, nowMs);
    for (const subscription of subscriptions.filter((s) => s.patientId === patientId)) {
      for (const dose of doses) {
        // A dose that was already past when the medicine or device was added is not a new reminder.
        const knownSince = Math.max(Date.parse(subscription.createdAt), Date.parse(dose.medicine.createdAt) || 0);
        if (dose.kind !== 'snoozed' && dose.dueAt + MINUTE_MS <= knownSince) continue;

        let delivery = byKey.get(`${subscription.id}|${dose.key}`);
        if (delivery && (delivery.status !== 'retry' || delivery.nextAttemptAt > nowMs)) continue;
        if (!delivery) {
          delivery = {
            key: dose.key,
            subscriptionId: subscription.id,
            patientId,
            medicineId: dose.medicine.id,
            slot: dose.slot,
            reminderTime: dose.time,
            date: dose.date,
            tokenHash: '',
            status: 'retry',
            attempts: 0,
            nextAttemptAt: 0,
            createdAt: nowMs,
          };
          deliveries.push(delivery);
        }
        const actionToken = crypto.randomBytes(24).toString('base64url');
        delivery.tokenHash = sha256(actionToken);
        delivery.attempts += 1;
        delivery.nextAttemptAt = nowMs + MINUTE_MS;
        jobs.push({ subscription, delivery, dose, payload: buildPayload(dose, prefs, actionToken) });
      }
    }
  }
  if (jobs.length === 0) return 0;

  // Saved before sending, so a button pressed straight away is recognised.
  await store.save();

  let sent = 0;
  const gone: PushSubscriptionRecord[] = [];
  for (let i = 0; i < jobs.length; i += SEND_CONCURRENCY) {
    await Promise.all(
      jobs.slice(i, i + SEND_CONCURRENCY).map(async ({ subscription, delivery, dose, payload }) => {
        try {
          await send(subscription, payload, {
            // An offline phone gets the reminder when it reconnects, but never after it stops being useful.
            TTL: (Math.max(MINUTE_MS, dose.expiresAt - nowMs) / 1000) | 0,
            // Same topic for one dose, so only its latest undelivered alert is kept.
            topic: sha256(`${dose.medicine.id}:${dose.date}:${dose.time}`).slice(0, 32),
          });
          delivery.status = 'sent';
          sent += 1;
        } catch (err) {
          if (handleSendError(err, delivery, nowMs) === 'gone') gone.push(subscription);
        }
      }),
    );
  }

  // Only these fields are written, and only to records that still exist: the patient may have answered
  // a reminder, or erased their data, while it was being sent.
  await RECORDS.pushDeliveries.model.collection.bulkWrite(
    jobs.map(({ delivery }) => ({
      updateOne: {
        filter: { _id: recordId('pushDeliveries', delivery) as never },
        update: { $set: { status: delivery.status, nextAttemptAt: delivery.nextAttemptAt }, $inc: { rev: 1 } },
      },
    })),
    { ordered: false },
  );
  for (const { id, endpoint } of gone) {
    // Skipped when the device has already registered a new address
    const removed = await RECORDS.pushSubscriptions.model.collection.deleteOne({
      _id: id as never,
      endpointLookup: endpointLookup(endpoint),
    });
    if (removed.deletedCount > 0) await RECORDS.pushDeliveries.model.collection.deleteMany({ subscriptionId: id });
  }
  return sent;
}

let dispatcherStarted = false;
export function startPushDispatcher() {
  if (dispatcherStarted) return;
  dispatcherStarted = true;
  const config = getPushConfig();
  if (!config.configured) {
    logger.warn('push_not_configured', { note: `Reminders will not arrive while the app is closed. ${config.reason}` });
    return;
  }
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runPushTick();
    } catch (err) {
      logger.error('push_dispatcher_failed', errorFields(err));
    } finally {
      running = false;
    }
  };
  setInterval(tick, TICK_MS).unref();
  void tick();
}

type PushStore = Pick<Required<StoreData>, 'pushSubscriptions' | 'pushDeliveries'>;

function removeSubscription(store: PushStore, id: string) {
  store.pushSubscriptions = store.pushSubscriptions.filter((s) => s.id !== id);
  store.pushDeliveries = store.pushDeliveries.filter((d) => d.subscriptionId !== id);
}

/** Loads every device that uses one of these addresses, and what was sent to those devices. */
async function loadDevices(endpoints: Array<string | undefined>, patientId?: string) {
  const lookups = endpoints.filter((e) => e !== undefined).map(endpointLookup);
  const byAddress = { endpointLookup: { $in: lookups } };
  const devices = { $or: patientId ? [byAddress, { patientId }] : [byAddress] };
  const ids = (await findRecords('pushSubscriptions', devices)).map((s) => s.id);
  return load(
    {
      pushSubscriptions: { where: { _id: { $in: ids } } },
      pushDeliveries: { where: { subscriptionId: { $in: ids } } },
    },
    [],
    patientId,
  );
}

// ---------- Express Router ----------
const subscriptionSchema = z.object({
  endpoint: z.string().max(2000).refine(isAllowedPushEndpoint),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}=*$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{20,30}=*$/),
  }),
});

export function createPushRouter(getPatientId: (req: express.Request) => string) {
  const router = express.Router();

  router.get(
    '/config',
    route(async (_req, res) => {
      const { configured, publicKey } = getPushConfig();
      res.json({ configured, publicKey });
    }),
  );

  /** Saves this device for the signed-in patient. */
  router.post(
    '/subscribe',
    route(async (req, res) => {
      const parsed = z
        .object({ subscription: subscriptionSchema, previousEndpoint: z.string().max(2000).optional() })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'This browser’s push service is not supported.' });
      if (!getPushConfig().configured) {
        return res.status(503).json({ error: 'Closed-app reminders are not set up on the server yet.' });
      }
      const { subscription, previousEndpoint } = parsed.data;
      const patientId = getPatientId(req);
      const store = await loadDevices([subscription.endpoint, previousEndpoint], patientId);
      let existing: PushSubscriptionRecord | undefined;
      for (const known of [...store.pushSubscriptions]) {
        if (known.endpoint !== subscription.endpoint && known.endpoint !== previousEndpoint) continue;
        if (known.patientId === patientId && !existing) existing = known;
        else removeSubscription(store, known.id); // One device belongs to one patient
      }
      const nowIso = new Date().toISOString();
      const record: PushSubscriptionRecord = {
        id: existing?.id || makeId('push'),
        patientId,
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        createdAt: existing?.createdAt || nowIso,
        lastSeenAt: nowIso,
      };
      const others = store.pushSubscriptions.filter((s) => s.id !== record.id);
      const mine = others
        .filter((s) => s.patientId === patientId)
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
        .slice(0, MAX_DEVICES_PER_PATIENT - 1);
      store.pushSubscriptions = [...others.filter((s) => s.patientId !== patientId), ...mine, record];
      const kept = new Set(store.pushSubscriptions.map((s) => s.id));
      store.pushDeliveries = store.pushDeliveries.filter((d) => kept.has(d.subscriptionId));
      await store.save();
      res.status(201).json({ ok: true });
    }),
  );

  const pendingTests = new Set<string>();
  router.post(
    '/test',
    route(async (req, res) => {
      const parsed = z.object({ endpoint: z.string().max(2000) }).safeParse(req.body);
      const [subscription] = parsed.success
        ? await findRecords('pushSubscriptions', {
            endpointLookup: endpointLookup(parsed.data.endpoint),
            patientId: getPatientId(req),
          })
        : [];
      if (!subscription) return res.status(404).json({ error: 'Turn on closed-app reminders on this device first.' });
      if (!getPushConfig().configured) {
        return res.status(503).json({ error: 'Closed-app reminders are not set up on the server yet.' });
      }
      if (!pendingTests.has(subscription.id)) {
        pendingTests.add(subscription.id);
        setTimeout(() => {
          const payload = JSON.stringify({
            title: 'Svayu',
            options: { body: 'Test: reminders can reach this device while Svayu is closed.', tag: 'svayu-push-test' },
          });
          sendWithWebPush(subscription, payload, { TTL: 300 })
            .catch((err) => {
              logger.warn('push_test_not_accepted', {
                httpStatus: err instanceof WebPushError ? err.statusCode : undefined,
              });
            })
            .finally(() => pendingTests.delete(subscription.id));
        }, TEST_DELAY_MS);
      }
      res.status(202).json({ delaySeconds: TEST_DELAY_MS / 1000 });
    }),
  );

  // The three routes below work without a sign-in, because the app and its session may be closed.
  // An endpoint is an unguessable address known only to its device, so it can stand in for one.

  /** Replaces a known device's push address. It never adds a device or changes who it belongs to. */
  router.post(
    '/renew',
    route(async (req, res) => {
      const parsed = z
        .object({ subscription: subscriptionSchema, previousEndpoint: z.string().max(2000) })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'This browser’s push service is not supported.' });
      const { subscription, previousEndpoint } = parsed.data;
      const store = await loadDevices([subscription.endpoint, previousEndpoint]);
      const existing = store.pushSubscriptions.find((s) => s.endpoint === previousEndpoint);
      if (!existing) return res.status(404).json({ error: 'Turn on closed-app reminders on this device again.' });
      for (const other of store.pushSubscriptions.filter((s) => s.endpoint === subscription.endpoint)) {
        if (other.id !== existing.id) removeSubscription(store, other.id);
      }
      Object.assign(existing, {
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        lastSeenAt: new Date().toISOString(),
      });
      await store.save();
      res.json({ ok: true });
    }),
  );

  router.post(
    '/unsubscribe',
    route(async (req, res) => {
      const parsed = z.object({ endpoint: z.string().max(2000) }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid device.' });
      const store = await loadDevices([parsed.data.endpoint]);
      const existing = store.pushSubscriptions.find((s) => s.endpoint === parsed.data.endpoint);
      if (existing) {
        removeSubscription(store, existing.id);
        await store.save();
      }
      res.json({ ok: true });
    }),
  );

  /** Taken, Snooze or Skip pressed on a notification. The app may be closed, so the token replaces the sign-in. */
  router.post(
    '/action',
    route(async (req, res) => {
      const parsed = z
        .object({
          token: z.string().min(20).max(64),
          action: z.enum(['taken', 'skip', 'snooze-5', 'snooze-10', 'snooze-15']),
        })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid reminder action.' });
      const nowMs = Date.now();
      const [reminder] = await findRecords('pushDeliveries', { tokenHash: sha256(parsed.data.token) });
      const patientId = reminder?.patientId ?? '';
      const [[device], [medicine], store] = await Promise.all([
        findRecords('pushSubscriptions', { _id: reminder?.subscriptionId ?? '', patientId }),
        findRecords('medicines', { _id: reminder?.medicineId ?? '', patientId }),
        loadForPatient(patientId, [
          ['pushDeliveries', { _id: reminder ? recordId('pushDeliveries', reminder) : '' }],
          ['medicationLogs', { medicineId: reminder?.medicineId ?? '', date: reminder?.date ?? '' }],
        ]),
      ]);
      const [delivery] = store.pushDeliveries;
      if (!delivery || !device || !medicine || nowMs - delivery.createdAt > ACTION_TOKEN_TTL_MS) {
        return res.status(410).json({ error: 'This reminder has expired. Open Svayu to record the dose.' });
      }

      const { action } = parsed.data;
      if (delivery.usedAction) {
        // A repeat of the same answer is a retry after a lost response. Anything else is refused.
        if (delivery.usedAction === action) return res.json({ ok: true });
        return res.status(410).json({ error: 'This reminder was already answered. Open Svayu to change it.' });
      }
      delivery.usedAction = action;
      const snoozeMinutes = action.startsWith('snooze-') ? Number(action.split('-')[1]) : undefined;
      const existingIdx = store.medicationLogs.findIndex(
        (l) =>
          l.patientId === delivery.patientId &&
          l.medicineId === medicine.id &&
          l.date === delivery.date &&
          l.reminderTime === delivery.reminderTime,
      );
      const entry: MedicationLog = {
        id: existingIdx >= 0 ? store.medicationLogs[existingIdx].id : makeId('mlog'),
        patientId: delivery.patientId,
        medicineId: medicine.id,
        medicineName: medicine.name,
        slot: delivery.slot,
        reminderTime: delivery.reminderTime,
        status: action === 'taken' ? 'taken' : action === 'skip' ? 'skipped_instructed' : 'delayed',
        snoozeMinutes,
        snoozedUntil: snoozeMinutes ? new Date(nowMs + snoozeMinutes * MINUTE_MS).toISOString() : undefined,
        loggedAt: new Date(nowMs).toISOString(),
        answeredAt: new Date(nowMs).toISOString(),
        date: delivery.date,
        note: '',
      };
      if (existingIdx >= 0) store.medicationLogs[existingIdx] = entry;
      else store.medicationLogs.unshift(entry);
      await store.save();
      res.status(201).json({ ok: true });
    }),
  );

  return router;
}
