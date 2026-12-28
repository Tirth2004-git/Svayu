import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mongo } from 'mongoose';
import { newDatabaseUrl, rawDatabase, startApp, type TestApp } from './helpers.ts';

describe('starting and stopping', () => {
  it('refuses to start without its settings, and names them without their values', async () => {
    const start = (env: Record<string, string>) =>
      startApp({ env }).then(
        () => 'started',
        (err: Error) => err.message,
      );
    const missing = await start({ MONGO_URL: '', SESSION_SECRET: 'short-secret', HEALTH_DATA_ENCRYPTION_KEY: '' });
    for (const name of ['MONGO_URL', 'SESSION_SECRET', 'HEALTH_DATA_ENCRYPTION_KEY'])
      assert.match(missing, new RegExp(name));
    assert.ok(!missing.includes('short-secret'));
  });

  it('does not start or print the address when MongoDB cannot be reached', async () => {
    const url = 'mongodb://dbuser:dbpassword@127.0.0.1:9/svayu?serverSelectionTimeoutMS=500';
    const outcome = await startApp({ mongoUrl: newDatabaseUrl(), env: { MONGO_URL: url } }).then(
      () => 'started',
      (err: Error) => err.message,
    );
    assert.match(outcome, /Could not connect to MongoDB/);
    assert.ok(!/dbuser|dbpassword/.test(outcome));
  });

  it('refuses a different encryption key, and finishes cleanly when told to stop', async () => {
    const mongoUrl = newDatabaseUrl();
    const first = await startApp({ mongoUrl });
    assert.equal(await first.stop({ keepDatabase: true }), 0);
    const saved = JSON.stringify(await rawDatabase(mongoUrl));
    const second = await startApp({ mongoUrl, env: { HEALTH_DATA_ENCRYPTION_KEY: 'a-completely-different-key' } }).then(
      () => 'started',
      (err: Error) => err.message,
    );
    assert.match(second, /not the key this database was saved with/);
    assert.ok(saved.length > 0);
  });
});

describe('web safety', () => {
  let app: TestApp;
  before(async () => {
    app = await startApp();
  });
  after(() => app?.stop());

  it('sets protective headers and keeps health answers out of caches', async () => {
    const res = await fetch(`${app.url}/api/health`);
    assert.match(res.headers.get('content-security-policy')!, /default-src 'self'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  it('refuses other websites', async () => {
    const from = (origin: string) =>
      fetch(`${app.url}/api/hospitals`, { headers: { Origin: origin } }).then((r) => r.status);
    assert.equal(await from('https://evil.example'), 403);
    assert.equal(await from('null'), 403);
    assert.equal(await from(app.url), 200);
  });

  it('answers broken, oversized and unknown requests without details', async () => {
    const { token } = await app.registerPatient();
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const broken = await fetch(`${app.url}/api/vitals`, { method: 'POST', headers, body: '{"a":' });
    assert.equal(broken.status, 400);
    const huge = await fetch(`${app.url}/api/vitals`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ a: 'x'.repeat(3_200_000) }),
    });
    assert.equal(huge.status, 413);
    assert.deepEqual(await app.request('GET', '/api/nothing-here', { token }), {
      status: 404,
      body: { error: 'Not found' },
    });
  });

  it('refuses database operators in place of values', async () => {
    const login = await app.request('POST', '/api/auth/login', {
      body: { email: { $ne: null }, password: { $ne: null } },
    });
    assert.equal(login.status, 400);
    const { token } = await app.registerPatient();
    const log = await app.request('POST', '/api/medicines/log', {
      token,
      body: { medicineId: { $ne: '' }, status: 'taken' },
    });
    assert.equal(log.status, 400);
  });

  it('ignores fields a caller must not set', async () => {
    const { token } = await app.registerPatient();
    const vital = await app.request('POST', '/api/vitals', {
      token,
      body: { type: 'spo2', value: 98, unit: '%', patientId: 'someone-else', id: 'chosen' },
    });
    assert.notEqual(vital.body.vital.patientId, 'someone-else');
    assert.notEqual(vital.body.vital.id, 'chosen');
  });

  it('slows down password guessing for one account, without locking out another', async () => {
    const victim = await app.registerPatient();
    const other = await app.registerPatient();
    const login = (email: string, password: string) =>
      app.request('POST', '/api/auth/login', { body: { email, password } });
    for (let i = 0; i < 10; i += 1) assert.equal((await login(victim.email, 'wrong')).status, 401);
    assert.equal((await login(victim.email, 'wrong')).status, 429);
    assert.equal((await login(other.email, other.password)).status, 200);
  });

  it('never logs personal details', async () => {
    const patient = await app.registerPatient();
    await app.request('GET', '/api/hospitals?q=secret-search');
    await app.request('PUT', '/api/patient/profile', { token: patient.token, body: { phone: '9999911111' } });
    for (const text of [patient.email, patient.token, 'secret-search', '9999911111', 'pat-']) {
      assert.ok(!app.output().includes(text), `${text.slice(0, 20)} was logged`);
    }
  });

  it('stores nothing private in a readable form', async () => {
    const patient = await app.registerPatient();
    await app.request('PUT', '/api/patient/profile', {
      token: patient.token,
      body: { fullName: 'Readable Name', allergies: ['Readable Allergy'] },
    });
    const medicine = { name: 'Readable Medicine', prescribedDose: '1' };
    assert.equal((await app.request('POST', '/api/medicines', { token: patient.token, body: medicine })).status, 201);
    const raw = JSON.stringify(await rawDatabase(app.mongoUrl));
    for (const text of ['Readable', patient.email, 'passwordHash']) assert.ok(!raw.includes(text), text);
  });

  it('pages through a long history', async () => {
    const { token } = await app.registerPatient();
    for (let i = 1; i <= 5; i += 1)
      await app.request('POST', '/api/vitals', { token, body: { type: 'spo2', value: 90 + i, unit: '%' } });
    const page = (n: number) => app.request('GET', `/api/patient/records/vitals?limit=2&page=${n}`, { token });
    const pages = [await page(1), await page(2), await page(3)];
    assert.deepEqual(
      pages.map((p) => p.body.records.map((v: any) => v.value)),
      [[95, 94], [93, 92], [91]],
    );
    assert.deepEqual(
      pages.map((p) => p.body.hasMore),
      [true, true, false],
    );
    assert.equal((await app.request('GET', '/api/patient/records/users', { token })).status, 400);
  });
});

describe('requests at the same moment', () => {
  let app: TestApp;
  before(async () => {
    app = await startApp();
  });
  after(() => app?.stop());
  const all = <T>(n: number, work: (i: number) => Promise<T>) =>
    Promise.all(Array.from({ length: n }, (_, i) => work(i)));

  it('create one account for one email address', async () => {
    const body = { name: 'Same Person', email: 'same@example.com', password: 'Test-Passw0rd' };
    const results = await all(8, () => app.request('POST', '/api/auth/register', { body }));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409, 409, 409]);
  });

  it('record one answer for one dose', async () => {
    const { token } = await app.registerPatient();
    const { medicine } = (
      await app.request('POST', '/api/medicines', { token, body: { name: 'Test', prescribedDose: '1' } })
    ).body;
    const body = { medicineId: medicine.id, reminderTime: '08:00', date: '2026-12-01', status: 'taken' };
    const results = await all(6, () => app.request('POST', '/api/medicines/log', { token, body }));
    assert.ok(
      results.every((r) => r.status === 201),
      JSON.stringify(results),
    );
    const { medicationLogs } = (await app.request('GET', '/api/patient/dashboard', { token })).body;
    assert.equal(medicationLogs.length, 1);
  });

  it('keep every change to one profile', async () => {
    const { token } = await app.registerPatient();
    const changes = [{ bloodGroup: 'B+' }, { district: 'Surat' }, { phone: '9000000000' }, { language: 'gu' }];
    const results = await all(4, (i) => app.request('PUT', '/api/patient/profile', { token, body: changes[i] }));
    assert.ok(
      results.every((r) => r.status === 200),
      JSON.stringify(results),
    );
    const { profile } = (await app.request('GET', '/api/patient/dashboard', { token })).body;
    for (const change of changes) for (const [k, v] of Object.entries(change)) assert.equal(profile[k], v);
  });

  it('use indexes for the searches the app relies on', async () => {
    const client = await mongo.MongoClient.connect(app.mongoUrl);
    const searches: Array<[string, object]> = [
      ['users', { emailLookup: 'x' }],
      ['medical_reports', { patientId: 'x' }],
      ['medicines', { patientId: 'x' }],
      ['vitals', { patientId: 'x' }],
      ['diet_reminders', { patientId: 'x', enabled: true }],
      ['medication_logs', { patientId: 'x', date: 'x', status: 'taken' }],
      ['family_members', { familyGroupId: 'x', status: 'active' }],
      ['doctor_grants', { patientId: 'x', doctorUserId: 'x' }],
      ['hospitals', { district: 'Surat', verificationStatus: 'verified' }],
      ['push_deliveries', { tokenHash: 'x' }],
    ];
    try {
      for (const [name, where] of searches) {
        const plan = JSON.stringify(await client.db().collection(name).find(where).explain('queryPlanner'));
        assert.ok(plan.includes('IXSCAN') || plan.includes('EXPRESS_IXSCAN'), name);
      }
    } finally {
      await client.close();
    }
  });
});
