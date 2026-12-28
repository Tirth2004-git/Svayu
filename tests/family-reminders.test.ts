/** Family doses around snoozes, midnight and time zones, with a clock the test controls. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import { hashPassword } from '../server/services/auth.ts';
import { dropDatabase, newDatabaseUrl, startApp, TEST_KEY, type TestApp } from './helpers.ts';

const at = (indiaTime: string) => Date.parse(`${indiaTime}+05:30`);

describe('family reminders', () => {
  const url = newDatabaseUrl();
  let tick: typeof import('../server/family.ts').runFamilyReminderTick;
  let load: typeof import('../server/repositories/records.ts').load;
  let connection: typeof import('../server/database/connection.ts');

  const everything = () =>
    load({
      familyMembers: { where: {} },
      familyMedicines: { where: {} },
      familyDoseLogs: { where: {} },
      familyDeliveries: { where: {} },
    });
  const run = async (indiaTime: string) => {
    mock.timers.setTime(at(indiaTime));
    await tick();
    const { familyDoseLogs, familyDeliveries } = await everything();
    return {
      status: familyDoseLogs[0]?.status,
      date: familyDoseLogs[0]?.date,
      reminders: familyDeliveries.filter((d) => d.kind === 'dose_reminder').length,
    };
  };
  const snooze = async (until: string) => {
    const store = await everything();
    Object.assign(store.familyDoseLogs[0], { status: 'snoozed', snoozedUntil: new Date(at(until)).toISOString() });
    await store.save();
  };

  before(async () => {
    process.env.HEALTH_DATA_ENCRYPTION_KEY = TEST_KEY;
    mock.timers.enable({ apis: ['Date'], now: at('2027-01-05T08:00:00') });
    connection = await import('../server/database/connection.ts');
    await connection.connectDatabase(url);
    await (await import('../server/database/indexes.ts')).ensureIndexes();
    ({ runFamilyReminderTick: tick } = await import('../server/family.ts'));
    ({ load } = await import('../server/repositories/records.ts'));
  });
  after(async () => {
    mock.timers.reset();
    await connection.disconnectDatabase();
    await dropDatabase(url);
  });
  beforeEach(async () => {
    const store = await everything();
    store.familyDoseLogs = [];
    store.familyDeliveries = [];
    store.familyMembers = [];
    store.familyMedicines = [];
    await store.save();
    const consent = { shareScheduleWithOwner: true, shareAdherenceReports: true, missedDoseAlertsToCaregivers: false, updatedAt: '' };
    const fresh = await everything();
    fresh.familyMembers.push({
      id: 'member', familyGroupId: 'owner', ownerUserId: 'owner', name: 'Ba', relationship: 'Mother', phoneHash: 'h',
      phoneMasked: '', phoneEncrypted: '', role: 'family_member', status: 'active', inviteCode: '', consent,
      language: 'gu', timezone: 'Asia/Kolkata', createdAt: '2027-01-01T00:00:00Z',
    });
    fresh.familyMedicines.push({
      id: 'medicine', familyGroupId: 'owner', memberId: 'member', name: 'Amlodipine', strength: '', medicineType: 'tablet',
      prescribedDose: '1', frequencyPreset: 'once', reminderTimes: ['23:50'], foodTiming: 'after_food',
      startDate: '2027-01-01', endDate: '', prescribingDoctor: '', instructionsEncrypted: '', enabled: true, paused: false,
      discontinued: false, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z',
    } as (typeof fresh.familyMedicines)[number]);
    await fresh.save();
  });

  it('reminds again after a snooze, and calls the dose missed only 30 minutes later', async () => {
    assert.deepEqual(await run('2027-01-05T23:51:00'), { status: undefined, date: undefined, reminders: 1 });
    await run('2027-01-06T00:21:00');
    await snooze('2027-01-06T00:40:00');
    assert.equal((await run('2027-01-06T00:39:00')).status, 'snoozed');
    assert.deepEqual(await run('2027-01-06T00:41:00'), { status: 'snoozed', date: '2027-01-05', reminders: 2 });
    assert.deepEqual(await run('2027-01-06T01:05:00'), { status: 'snoozed', date: '2027-01-05', reminders: 2 });
    assert.deepEqual(await run('2027-01-06T01:11:00'), { status: 'missed', date: '2027-01-05', reminders: 2 });
  });

  it('follows a late-evening dose past midnight, under the day it belongs to', async () => {
    assert.equal((await run('2027-01-06T00:03:00')).reminders, 1);
    assert.equal((await run('2027-01-06T00:15:00')).status, undefined);
    assert.deepEqual(await run('2027-01-06T00:21:00'), { status: 'missed', date: '2027-01-05', reminders: 1 });
  });

  it('does not invent a missed dose from before the medicine was added', async () => {
    const store = await everything();
    store.familyMedicines[0].createdAt = new Date(at('2027-01-06T00:10:00')).toISOString();
    await store.save();
    assert.deepEqual(await run('2027-01-06T00:25:00'), { status: undefined, date: undefined, reminders: 0 });
  });
});

describe('one phone in two families', () => {
  let app: TestApp;
  before(async () => {
    app = await startApp({ env: { OTP_LOG_TO_CONSOLE: 'true', NODE_ENV: 'test', DISABLE_HMR: 'true' } });
  });
  after(() => app?.stop());
  const call = (method: string, route: string, token?: string, body?: unknown) => app.request(method, route, { token, body });
  const codes = () => [...app.output().matchAll(/OTP:? (\d{6})/g)].map((m) => m[1]);

  it('each code opens its own family, wrong codes count for both, and days follow the member', async () => {
    assert.ok((await hashPassword('x')).hash); // The same hashing the codes use
    const phone = '9200000001';
    const owners = [(await app.registerPatient()).token, (await app.registerPatient()).token];
    const invite = async (token: string, number: string) => {
      const seen = codes().length;
      const res = await call('POST', '/api/family/members/invite', token, {
        name: 'Ba', relationship: 'Mother', phone: number, timezone: 'Pacific/Kiritimati',
      });
      assert.equal(res.status, 201);
      for (let i = 0; i < 60 && codes().length === seen; i += 1) await new Promise((r) => setTimeout(r, 50));
      return { id: res.body.member.id as string, code: codes().at(-1)! };
    };
    const verify = (otp: string, number = phone) =>
      call('POST', '/api/family/otp/verify', undefined, {
        phone: number, otp,
        consent: { shareScheduleWithOwner: true, shareAdherenceReports: true, missedDoseAlertsToCaregivers: false },
      });
    const first = await invite(owners[0], phone);
    const second = await invite(owners[1], phone);
    const wrong = ['000000', '000001'].find((c) => c !== first.code && c !== second.code)!;
    assert.equal((await verify(wrong)).status, 401);
    const opened = await verify(first.code);
    assert.deepEqual([opened.status, opened.body.member?.id], [200, first.id]);
    assert.equal((await verify(second.code)).body.member?.id, second.id);

    // Five wrong codes close every open invitation of the number
    const other = '9200000002';
    const a = await invite(owners[0], other);
    const b = await invite(owners[1], other);
    for (let i = 0; i < 5; i += 1) assert.equal((await verify('000002', other)).status, 401);
    for (const { code } of [a, b]) assert.equal((await verify(code, other)).status, 401);

    // Days follow the member's time zone (UTC+14), not the owner's
    const { token } = opened.body;
    const made = await call('POST', '/api/family/medicines', token, {
      memberId: first.id, name: 'Tablet', prescribedDose: '1', reminderTimes: ['23:59'], startDate: '2026-01-01',
    });
    const theirDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Kiritimati' }).format();
    const [dose] = (await call('GET', '/api/family/overview', owners[0])).body.todaySchedule;
    assert.equal(dose.date, theirDay);
    const ack = (body: object) =>
      call('POST', '/api/family/doses/ack', token, {
        memberId: first.id, medicineId: made.body.id, scheduledTime: '23:59', date: theirDay, status: 'taken', ...body,
      });
    assert.equal((await ack({ scheduledTime: '03:33' })).status, 400);
    assert.equal((await ack({})).status, 200);
    const late = await ack({ status: 'skipped', answeredAt: new Date(Date.now() - 60_000).toISOString() });
    assert.equal(late.body.log.status, 'taken');
    const { daily } = (await call('GET', '/api/family/reports', owners[0])).body;
    assert.deepEqual([daily.length, daily[6].taken], [7, 1]);
  });
});
