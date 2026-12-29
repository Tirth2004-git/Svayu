/**
 * Runs the real server against a throwaway database and checks erase, consent and encryption.
 * Run with: npm run test:privacy
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mongo } from 'mongoose';
import { rawDatabase, startApp, type TestApp } from './helpers.ts';

const newId = (row: any) => (row.medicine ?? row.vital ?? row.reminder ?? row.recipe ?? row.member ?? row).id as string;

describe('privacy', () => {
  let app: TestApp;
  let doctor: string;
  let doctorId: string;
  const people: Record<
    'asha' | 'bela',
    { token: string; id: string; email: string; password: string; memberId: string }
  > = {} as never;

  const call = async (method: string, route: string, token: string, body?: unknown, status?: number) => {
    const res = await app.request(method, route, { token, body });
    if (status) assert.equal(res.status, status, `${method} ${route}: ${JSON.stringify(res.body)}`);
    return res;
  };

  /** One of everything a patient can save. */
  async function fill(name: 'asha' | 'bela') {
    const mark = `MARK${name.toUpperCase()}`;
    const account = await app.registerPatient();
    const { token } = account;
    const profile = await call(
      'PUT',
      '/api/patient/profile',
      token,
      { fullName: `${mark}-name`, allergies: [`${mark}-allergy`] },
      200,
    );
    const med = await call(
      'POST',
      '/api/medicines',
      token,
      { name: `${mark}-medicine`, prescribedDose: '1', reminderTimes: ['08:00'] },
      201,
    );
    await call(
      'POST',
      '/api/medicines/log',
      token,
      { medicineId: newId(med.body), reminderTime: '08:00', date: '2026-12-01', status: 'taken' },
      201,
    );
    await call('POST', '/api/vitals', token, { type: 'weight', value: 70, unit: 'kg', notes: `${mark}-note` }, 201);
    await call('POST', '/api/water/log', token, { amountMl: 250 });
    const member = await call('POST', '/api/family/members/invite', token, {
      name: `${mark}-relative`,
      relationship: 'parent',
      phone: name === 'asha' ? '+919876543210' : '+919876543211',
      role: 'family_member',
      timezone: 'Asia/Kolkata',
      language: 'en',
    });
    assert.ok(member.status < 300, JSON.stringify(member.body));
    people[name] = { ...account, id: profile.body.profile.id, memberId: newId(member.body) };
  }

  before(async () => {
    app = await startApp();
    await fill('asha');
    await fill('bela');
    const admin = (await app.request('POST', '/api/admin/login', { body: { passcode: 'test-admin-passcode' } })).body
      .token;
    const made = await app.request('POST', '/api/auth/register', {
      body: {
        name: 'Doctor',
        email: 'doctor@example.com',
        password: 'Test-Passw0rd',
        role: 'doctor',
        registrationNumber: 'TEST-1',
      },
    });
    doctor = made.body.token;
    doctorId = made.body.user.id;
    await call('PATCH', `/api/admin/doctors/${doctorId}`, admin, { status: 'approved' }, 200);
  });
  after(() => app?.stop());

  it('nothing personal can be read directly in the database', async () => {
    const raw = JSON.stringify(await rawDatabase(app.mongoUrl));
    for (const text of ['MARKASHA', 'MARKBELA', people.asha.email, '9876543210', 'passwordHash']) {
      assert.ok(!raw.includes(text), `${text} is readable`);
    }
  });

  it('a doctor sees only what the patient shares', async () => {
    const { token, id } = people.asha;
    const view = () => call('GET', `/api/doctor/patients/${id}`, doctor);
    assert.equal((await view()).status, 403);
    await call('POST', '/api/patient/doctors', token, { email: 'doctor@example.com', switchOnConsents: true }, 201);
    await call('PUT', '/api/patient/profile', token, { doctorAccessConsent: true, shareReportsConsent: false, shareSummariesConsent: false }, 200);
    const withheld = await view();
    assert.equal(withheld.status, 200);
    assert.equal(withheld.body.reportsWithheld, true);
    assert.deepEqual([withheld.body.reports, withheld.body.summaries], [[], []]);
    assert.equal((await call('GET', `/api/doctor/patients/${people.bela.id}`, doctor)).status, 403);
    await call('PUT', '/api/patient/profile', token, { doctorAccessConsent: false }, 200);
    assert.equal((await view()).status, 403);
  });

  it('a family owner cannot give consent for a member', async () => {
    const { token, memberId } = people.bela;
    const all = { shareScheduleWithOwner: true, shareAdherenceReports: true, missedDoseAlertsToCaregivers: true };
    await call('PUT', `/api/family/members/${memberId}/consent`, token, all, 403);
    const { body } = await call('GET', '/api/family/overview', token, undefined, 200);
    const { deliveries, medicines } = body;
    assert.deepEqual([deliveries.filter((d: any) => d.kind !== 'invitation'), medicines], [[], []]); // The invitation is the owner's own
  });

  it('erase removes everything about one patient and nothing about anyone else', async () => {
    const { asha, bela } = people;
    // A record in a personal list that has no screen of its own
    const client = await mongo.MongoClient.connect(app.mongoUrl);
    await client
      .db()
      .collection('diet_plans')
      .insertOne({ _id: 'left-over' as never, patientId: asha.id });
    await client.close();
    const before = await rawDatabase(app.mongoUrl);
    const mine = (db: Record<string, any[]>, who: { id: string; memberId: string }) =>
      Object.entries(db).flatMap(([list, rows]) =>
        rows
          .filter((r) => JSON.stringify(r).includes(who.id) || JSON.stringify(r).includes(who.memberId))
          .map((r) => `${list}/${r._id}`),
      );
    assert.ok(mine(before, asha).length > 8);

    const erased = await call('DELETE', '/api/patient/data', asha.token, { password: asha.password, confirm: 'DELETE' });
    assert.deepEqual(erased.body, { ok: true, accountDeleted: true });
    const saved = await rawDatabase(app.mongoUrl);
    assert.deepEqual(mine(saved, asha), []);
    assert.deepEqual(mine(saved, bela), mine(before, bela));
    assert.ok(saved.foods.length > 600 && saved.hospitals.length > 0);
    assert.equal((await call('GET', '/api/patient/dashboard', bela.token)).body.profile.fullName, 'MARKBELA-name');

    assert.equal((await call('GET', '/api/patient/dashboard', asha.token)).status, 401);
    const login = await app.request('POST', '/api/auth/login', {
      body: { email: asha.email, password: asha.password },
    });
    assert.equal(login.status, 401);
  });

  it('nothing can be read or erased without an account', async () => {
    assert.equal((await app.request('GET', '/api/patient/dashboard')).status, 401);
    assert.equal((await app.request('DELETE', '/api/patient/data')).status, 401);
  });
});
