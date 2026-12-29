import assert from 'node:assert/strict';
import net from 'node:net';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase, isDatabaseReady } from '../server/database/connection.ts';
import { describeDatabaseError } from '../server/database/errors.ts';
import { ALL_MODELS, ensureIndexes } from '../server/database/indexes.ts';
import { ConflictError, countRecords, findRecords, load, loadForPatient } from '../server/repositories/records.ts';
import { defaultProfile } from '../server/services/patientDefaults.ts';
import type { UserAccount, VitalRecord } from '../server/types.ts';
import { dropDatabase, newDatabaseUrl, startApp, type TestApp, TEST_KEY } from './helpers.ts';

const NOW = '2026-12-01T08:00:00.000Z';
const user = (id: string): UserAccount => ({
  id,
  email: `${id}@example.com`,
  name: 'Private Name',
  role: 'patient',
  accountStatus: 'active',
  passwordHash: 'hash',
  passwordSalt: 'salt',
  createdAt: NOW,
});
const vital = (id: string, patientId: string, value = 98): VitalRecord => ({
  id,
  patientId,
  type: 'spo2',
  value,
  unit: '%',
  measuredAt: NOW,
  source: 'self_reported',
  enteredBy: 'Private Name',
  createdAt: NOW,
});

describe('database layer', () => {
  const url = newDatabaseUrl();
  before(async () => {
    process.env.HEALTH_DATA_ENCRYPTION_KEY = TEST_KEY;
    await connectDatabase(url);
    await ensureIndexes();
    for (const id of ['pat-a', 'pat-b']) {
      const store = await load({}, ['users', 'patientProfiles']);
      store.users.push(user(id));
      store.patientProfiles[id] = defaultProfile(id);
      await store.save();
    }
  });
  after(async () => {
    await disconnectDatabase();
    await dropDatabase(url);
  });

  it('connects and answers a health check', async () => {
    assert.equal(await isDatabaseReady(), true);
  });

  it('has one model for each collection, and every collection and index exists', async () => {
    const names = ALL_MODELS.map((m) => m.collection.name);
    assert.equal(new Set(names).size, 40);
    assert.equal(names.length, 40);
    const saved = (await mongoose.connection.db!.listCollections().toArray()).map((c) => c.name);
    for (const model of ALL_MODELS) {
      assert.ok(saved.includes(model.collection.name), model.collection.name);
      const existing = (await model.collection.indexes()).map((i) => JSON.stringify(i.key));
      for (const [spec] of model.schema.indexes()) {
        assert.ok(existing.includes(JSON.stringify(spec)), `${model.collection.name} ${JSON.stringify(spec)}`);
      }
    }
    await ensureIndexes(); // Safe to repeat
  });

  it('creates, reads, updates and deletes a record', async () => {
    const created = await loadForPatient('pat-a', [], ['vitals']);
    created.vitals.push(vital('v1', 'pat-a'));
    await created.save();
    assert.deepEqual(await findRecords('vitals', { patientId: 'pat-a' }), [vital('v1', 'pat-a')]);

    const changed = await loadForPatient('pat-a', ['vitals']);
    changed.vitals[0].value = 95;
    await changed.save();
    assert.equal((await findRecords('vitals', { _id: 'v1' }))[0].value, 95);

    const removed = await loadForPatient('pat-a', ['vitals']);
    removed.vitals = [];
    await removed.save();
    assert.equal(await countRecords('vitals', { patientId: 'pat-a' }), 0);
  });

  it('refuses invalid data and unknown fields, and saves nothing', async () => {
    const bad = [
      { ...vital('v2', 'pat-a'), value: 'not a number' },
      { ...vital('v2', 'pat-a'), type: 'unknown' },
      { ...vital('v2', 'pat-a'), isAdmin: true },
      { ...vital('v2', 'pat-a'), measuredAt: undefined },
    ];
    for (const row of bad) {
      const store = await loadForPatient('pat-a', [], ['vitals']);
      store.vitals.push(row as never);
      const err = await store.save().then(
        () => null,
        (e: unknown) => e,
      );
      assert.equal(describeDatabaseError(err)?.status, 400, JSON.stringify(row));
    }
    assert.equal(await countRecords('vitals'), 0);
  });

  it('never lets a filter reach another patient’s records', async () => {
    const store = await loadForPatient('pat-b', [], ['vitals']);
    store.vitals.push(vital('v-b', 'pat-b'));
    await store.save();
    const asA = await loadForPatient('pat-a', [['vitals', { _id: 'v-b', patientId: 'pat-b' }]]);
    assert.deepEqual(asA.vitals, []);
  });

  it('refuses to overwrite a change made in the meantime', async () => {
    const [first, second] = await Promise.all([
      loadForPatient('pat-a', ['patientProfiles']),
      loadForPatient('pat-a', ['patientProfiles']),
    ]);
    first.patientProfiles['pat-a'].district = 'Surat';
    second.patientProfiles['pat-a'].district = 'Rajkot';
    await first.save();
    await assert.rejects(second.save(), ConflictError);
    assert.equal((await findRecords('patientProfiles', { _id: 'pat-a' }))[0].district, 'Surat');
  });

  it('saves all changes of one request or none of them', async () => {
    const store = await loadForPatient('pat-a', [], ['vitals', 'doctorGrants']);
    store.vitals.push(vital('v3', 'pat-a'));
    store.doctorGrants.push(
      { id: 'g1', patientId: 'pat-a', doctorUserId: 'd', createdAt: NOW },
      { id: 'g2', patientId: 'pat-a', doctorUserId: 'd', createdAt: NOW }, // Not allowed twice
    );
    await assert.rejects(store.save(), ConflictError);
    assert.equal(await countRecords('vitals', { _id: 'v3' }), 0);
  });

  it('keeps names and password hashes out of readable fields', async () => {
    const raw = JSON.stringify(await mongoose.connection.db!.collection('users').find().toArray());
    for (const secret of ['Private Name', 'example.com', 'passwordHash']) assert.ok(!raw.includes(secret), secret);
  });

  it('explains database errors without quoting data', () => {
    const named = (name: string, message = 'secret value', extra = {}) =>
      Object.assign(new Error(message), { name }, extra);
    assert.equal(describeDatabaseError(named('MongoServerSelectionError'))?.status, 503);
    assert.equal(describeDatabaseError(named('MongoServerError', 'secret value', { code: 11000 }))?.status, 409);
    assert.equal(describeDatabaseError(named('TypeError')), null);
    assert.ok(!JSON.stringify(describeDatabaseError(named('CastError', 'secret value', { path: 'age' }))).includes('secret'));
  });
});

describe('when the database goes away', () => {
  let app: TestApp;
  let proxy: net.Server;
  let mongoUrl: string;
  const open = new Set<net.Socket>();

  before(async () => {
    mongoUrl = newDatabaseUrl();
    const target = new URL(mongoUrl);
    proxy = net.createServer((client) => {
      const server = net.connect(Number(target.port), target.hostname);
      for (const s of [client, server]) {
        open.add(s);
        s.on('error', () => {});
        s.on('close', () => (client.destroy(), server.destroy()));
      }
      client.pipe(server).pipe(client);
    });
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    const through = new URL(mongoUrl);
    through.port = String((proxy.address() as net.AddressInfo).port);
    through.search = '?directConnection=true';
    app = await startApp({ mongoUrl, env: { MONGO_URL: through.toString() } });
  });
  after(async () => {
    proxy.close();
    await app?.stop();
  });

  it('says so in the health check and in answers, and still stops cleanly', async () => {
    const { token } = await app.registerPatient();
    assert.deepEqual((await app.request('GET', '/api/health')).body, { ok: true, app: 'Svayu', database: 'up' });
    proxy.close();
    for (const s of open) s.destroy();
    const health = await app.request('GET', '/api/health');
    assert.equal(health.status, 503);
    assert.equal(health.body.database, 'down');
    const res = await app.request('GET', '/api/patient/dashboard', { token });
    assert.equal(res.status, 503, JSON.stringify(res.body));
    assert.match(res.body.error, /cannot be reached right now/);
    assert.equal(await app.stop(), 0);
  });
});

describe('what the API accepts', () => {
  let app: TestApp;
  let token: string;
  before(async () => {
    app = await startApp();
    token = (await app.registerPatient()).token;
  });
  after(() => app?.stop());
  const send = async (method: string, route: string, body: unknown) =>
    (await app.request(method, route, { token, body })).status;

  it('refuses dates, times and time zones that do not exist', async () => {
    const medicine = { name: 'Test', prescribedDose: '1 tablet', reminderTimes: ['08:00'], startDate: '2026-12-01' };
    assert.equal(await send('POST', '/api/medicines', medicine), 201);
    assert.equal(await send('POST', '/api/medicines', { ...medicine, endDate: '' }), 201);
    assert.equal(await send('POST', '/api/medicines', { ...medicine, startDate: '2026-02-30' }), 400);
    assert.equal(await send('POST', '/api/medicines', { ...medicine, reminderTimes: ['99:99'] }), 400);
    assert.equal(await send('PUT', '/api/reminders/prefs', { timezone: 'Mars/Base' }), 400);
    assert.equal(await send('PUT', '/api/reminders/prefs', { timezone: 'Asia/Kolkata' }), 200);
    const reading = { type: 'spo2', value: 98, unit: '%' };
    assert.equal(await send('POST', '/api/vitals', { ...reading, measuredAt: 'yesterday' }), 400);
    assert.equal(await send('POST', '/api/vitals', { ...reading, measuredAt: '2999-01-01T00:00:00Z' }), 400);
    assert.equal(await send('POST', '/api/vitals', { ...reading, measuredAt: NOW }), 201);
  });

  it('pausing switches reminders off through either route', async () => {
    const list = async () => (await app.request('GET', '/api/patient/dashboard', { token })).body.medicines;
    const [med] = await list();
    assert.equal(await send('PATCH', `/api/medicines/${med.id}`, { paused: true }), 200);
    assert.equal((await list())[0].enabled, false);
  });
});
