import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import { generateVAPIDKeys, WebPushError } from 'web-push';
import type { PushSender } from '../server/push.ts';
import type { MedicationLog, MedicineItem, NotificationPreferences, PushSubscriptionRecord } from '../server/types.ts';
import { dropDatabase, newDatabaseUrl, startApp, TEST_KEY, type TestApp } from './helpers.ts';

const PATIENT = 'patient-1';
const at = (indiaTime: string) => Date.parse(`${indiaTime}+05:30`);

describe('closed-app medicine reminders', () => {
  const mongoUrl = newDatabaseUrl();
  let runPushTick: typeof import('../server/push.ts').runPushTick;
  let records: typeof import('../server/repositories/records.ts');
  let connection: typeof import('../server/database/connection.ts');
  let prefs: NotificationPreferences;
  let sent: Array<{ message: any; ttl: number }> = [];

  const accept: PushSender = async (_subscription, payload, options) => {
    sent.push({ message: JSON.parse(payload), ttl: options.TTL });
  };
  const reject =
    (status: number): PushSender =>
    async () => {
      throw new WebPushError('rejected', status, {}, '', '');
    };
  const tick = (indiaTime: string, send = accept) => {
    sent = [];
    return runPushTick(at(indiaTime), send);
  };
  const medicine = (changes: Partial<MedicineItem> = {}): MedicineItem => ({
    id: 'med-1',
    patientId: PATIENT,
    name: 'Metformin',
    genericName: '',
    strength: '500 mg',
    prescribedDose: '1 tablet',
    frequency: '',
    slots: [],
    reminderTimes: ['08:00', '23:50'],
    foodTiming: 'after_food',
    startDate: '2027-01-01',
    endDate: '',
    prescribingDoctor: '',
    instructions: '',
    active: true,
    createdAt: '2026-12-01T00:00:00Z',
    ...changes,
  });
  const log = (changes: Partial<MedicationLog>): MedicationLog => ({
    id: 'log-1',
    patientId: PATIENT,
    medicineId: 'med-1',
    medicineName: 'Metformin',
    slot: 'morning',
    reminderTime: '08:00',
    status: 'taken',
    loggedAt: '',
    date: '2027-01-05',
    note: '',
    ...changes,
  });

  const save = async (rows: {
    medicines?: MedicineItem[];
    medicationLogs?: MedicationLog[];
    notificationPrefs?: NotificationPreferences;
    pushSubscriptions?: PushSubscriptionRecord[];
    pushDeliveries?: [];
  }) => {
    const store = await records.load({
      medicines: { where: {} },
      medicationLogs: { where: {} },
      notificationPrefs: { where: {} },
      pushSubscriptions: { where: {} },
      pushDeliveries: { where: {} },
    });
    const { notificationPrefs, ...lists } = rows;
    Object.assign(store, lists, notificationPrefs ? { notificationPrefs: { [PATIENT]: notificationPrefs } } : {});
    await store.save();
  };

  before(async () => {
    process.env.HEALTH_DATA_ENCRYPTION_KEY = TEST_KEY;
    connection = await import('../server/database/connection.ts');
    records = await import('../server/repositories/records.ts');
    ({ runPushTick } = await import('../server/push.ts'));
    await connection.connectDatabase(mongoUrl);
    await (await import('../server/database/indexes.ts')).ensureIndexes();
    prefs = (await import('../server/services/patientDefaults.ts')).defaultNotificationPrefs(PATIENT);
  });
  after(async () => {
    await connection.disconnectDatabase();
    await dropDatabase(mongoUrl);
  });
  beforeEach(() =>
    save({
      medicines: [medicine()],
      medicationLogs: [],
      pushDeliveries: [],
      notificationPrefs: prefs,
      pushSubscriptions: [
        {
          id: 'device-1',
          patientId: PATIENT,
          endpoint: 'https://fcm.googleapis.com/fcm/send/test',
          keys: { p256dh: 'test', auth: 'test' },
          createdAt: '2026-12-01T00:00:00Z',
          lastSeenAt: '2026-12-01T00:00:00Z',
        },
      ],
    }),
  );

  it('sends once at the due time, then one missed-dose follow-up', async () => {
    assert.equal(await tick('2027-01-05T07:59:59'), 0);
    assert.equal(await tick('2027-01-05T08:00:01'), 1);
    assert.match(sent[0].message.options.body, /Metformin 500 mg/);
    assert.ok(sent[0].ttl <= 30 * 60);
    assert.equal(await tick('2027-01-05T08:00:16'), 0);
    assert.equal(await tick('2027-01-05T08:30:01'), 1);
    assert.match(sent[0].message.options.tag, /:missed$/);
    assert.equal(await tick('2027-01-05T08:45:00'), 0);
  });

  it('stays quiet once the dose is recorded', async () => {
    await save({ medicationLogs: [log({ status: 'taken' })] });
    assert.equal(await tick('2027-01-05T08:01:00'), 0);
    assert.equal(await tick('2027-01-05T08:40:00'), 0);
  });

  it('follows late-evening doses and snoozes past midnight', async () => {
    assert.equal(await tick('2027-01-05T23:50:05'), 1);
    assert.equal(await tick('2027-01-06T00:20:05'), 1);
    assert.equal(sent[0].message.options.data.date, '2027-01-05');

    const snoozedUntil = new Date(at('2027-01-06T00:05:00')).toISOString();
    await save({ medicationLogs: [log({ reminderTime: '23:50', status: 'delayed', snoozedUntil })] });
    assert.equal(await tick('2027-01-06T00:04:50'), 0);
    assert.equal(await tick('2027-01-06T00:05:05'), 1);
    assert.equal(await tick('2027-01-06T00:05:20'), 0);
  });

  it('skips medicines that are paused, off, stopped, ended or not started', async () => {
    const inactive: Array<Partial<MedicineItem>> = [
      { paused: true },
      { enabled: false },
      { discontinued: true },
      { endDate: '2027-01-04' },
      { startDate: '2027-01-06' },
      { patientId: 'someone-else' },
    ];
    for (const changes of inactive) {
      await save({ medicines: [medicine(changes)] });
      assert.equal(await tick('2027-01-05T08:01:00'), 0, JSON.stringify(changes));
    }
  });

  it('does not alert for a dose that was past when the medicine was added', async () => {
    await save({ medicines: [medicine({ createdAt: new Date(at('2027-01-05T08:10:00')).toISOString() })] });
    assert.equal(await tick('2027-01-05T08:12:00'), 0);
  });

  it('uses the patient’s own time zone', async () => {
    await save({ notificationPrefs: { ...prefs, timezone: 'America/New_York' } });
    assert.equal(await tick('2027-01-05T08:01:00'), 0);
    assert.equal(await runPushTick(Date.parse('2027-01-05T13:00:05Z'), accept), 1);
  });

  it('sends one reminder when two servers look at the same moment', async () => {
    const counts = await Promise.all([1, 2, 3].map(() => runPushTick(at('2027-01-05T08:00:01'), accept)));
    assert.equal(
      counts.reduce((a, b) => a + b),
      1,
    );
  });

  it('retries a temporary failure and forgets a device that is gone', async () => {
    await tick('2027-01-05T08:00:01', reject(503));
    assert.equal(await tick('2027-01-05T08:01:01'), 1);

    await tick('2027-01-05T23:50:01', reject(410));
    assert.equal(await records.countRecords('pushSubscriptions'), 0);
    assert.equal(await records.countRecords('pushDeliveries'), 0);
  });
});

describe('push routes', () => {
  let app: TestApp;
  const device = (id: string) => {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    return {
      endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
      keys: { p256dh: ecdh.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
    };
  };

  before(async () => {
    const { publicKey, privateKey } = generateVAPIDKeys();
    app = await startApp({
      env: { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: 'https://example.com' },
    });
  });
  after(() => app?.stop());

  it('needs a signed-in patient to add or test a device', async () => {
    const subscription = device('a');
    const body = { subscription };
    assert.equal((await app.request('POST', '/api/push/subscribe', { body })).status, 401);
    assert.equal(
      (await app.request('POST', '/api/push/test', { body: { endpoint: subscription.endpoint } })).status,
      401,
    );
    const { token } = await app.registerPatient();
    assert.equal((await app.request('POST', '/api/push/subscribe', { body, token })).status, 201);
  });

  it('does not let one patient test another patient’s device', async () => {
    const subscription = device('b');
    const owner = await app.registerPatient();
    const other = await app.registerPatient();
    await app.request('POST', '/api/push/subscribe', { body: { subscription }, token: owner.token });
    const res = await app.request('POST', '/api/push/test', {
      body: { endpoint: subscription.endpoint },
      token: other.token,
    });
    assert.equal(res.status, 404);
  });

  it('refuses addresses that are not a known push service', async () => {
    const { token } = await app.registerPatient();
    for (const endpoint of [
      'https://127.0.0.1/x',
      'http://fcm.googleapis.com/x',
      'https://fcm.googleapis.com.example.com/x',
      'https://notpush.apple.com/x',
    ]) {
      const subscription = { ...device('c'), endpoint };
      const res = await app.request('POST', '/api/push/subscribe', { body: { subscription }, token });
      assert.equal(res.status, 400, endpoint);
    }
  });

  it('renews only a known device, and refuses a made-up action token', async () => {
    const { token } = await app.registerPatient();
    const first = device('d');
    await app.request('POST', '/api/push/subscribe', { body: { subscription: first }, token });
    const renew = (previousEndpoint: string) =>
      app.request('POST', '/api/push/renew', { body: { subscription: device('e'), previousEndpoint } });
    assert.equal((await renew('https://fcm.googleapis.com/fcm/send/unknown')).status, 404);
    assert.equal((await renew(first.endpoint)).status, 200);
    const action = await app.request('POST', '/api/push/action', { body: { token: 'x'.repeat(32), action: 'taken' } });
    assert.equal(action.status, 410);
  });
});
