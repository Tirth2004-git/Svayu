import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { filterHospitals, NO_FILTER } from '../src/lib/hospitalFilter.ts';
import { signInAdmin, newDatabaseUrl, rawDatabase, startApp, type TestApp } from './helpers.ts';

const PHRASE = 'DELETE ALL HOSPITALS';

describe('managing hospitals as an admin', () => {
  let app: TestApp;
  let admin: string;
  let patient: string;
  let adminId: string;
  const mongoUrl = newDatabaseUrl();
  const call = async (method: string, path: string, body?: unknown, status = 200, token = admin) => {
    const res = await app.request(method, `/api/admin${path}`, { token, body });
    assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(res.body)}`);
    return res.body;
  };
  const signIn = () => signInAdmin(app);
  const overview = () => call('GET', '/overview');
  const add = async (name: string, more = {}) =>
    (await call('POST', '/hospitals', { name, type: 'Private', district: 'Surat', address: 'Ring Road', phone: '0261-2345678', specialties: ['Surgeon'], ...more }, 201)).hospital;
  const csv = (rows: string) => `name,district,address,phone\n${rows}`;

  before(async () => {
    app = await startApp({ mongoUrl });
    ({ token: patient } = await app.registerPatient());
    admin = await signIn();
    adminId = JSON.parse(Buffer.from(admin.split('.')[0], 'base64url').toString()).userId;
  });
  after(() => app?.stop());

  it('lists hospitals, and keeps an edit', async () => {
    const h = await add('Edit Me');
    const changes = {
      name: 'Edited Hospital',
      type: 'CHC',
      district: 'Navsari',
      address: 'New Road 1',
      phone: '+91 79 1234 5678 / 108',
      opdTimings: 'Daily',
      emergencyAvailable: false,
      specialties: ['Eye, Ear'],
      departments: [],
      doctors: ['Dr. A, MD'],
      lat: 21.1,
      lng: 72.8,
      verificationStatus: 'verified',
    };
    assert.equal((await call('PUT', `/hospitals/${h.id}`, changes)).updatedCount, 1);
    const { hospital } = await call('GET', `/hospitals/${h.id}`);
    for (const [field, value] of Object.entries(changes)) assert.deepEqual(hospital[field], value, field);
    assert.ok(hospital.verifiedAt);
    assert.equal(hospital.sourceRef, h.sourceRef);
    assert.equal((await overview()).hospitals.find((x: any) => x.id === h.id).name, 'Edited Hospital');

    await call('PUT', `/hospitals/${h.id}`, { lat: null, lng: null, verificationStatus: 'pending' });
    const cleared = (await call('GET', `/hospitals/${h.id}`)).hospital;
    assert.deepEqual([cleared.lat, cleared.lng, cleared.verifiedAt, cleared.name], [undefined, undefined, undefined, 'Edited Hospital']);
    assert.equal((await call('PUT', `/hospitals/${h.id}`, { name: 'Edited Hospital' })).updatedCount, 0);
  });

  it('refuses invalid edits, names the field and changes nothing', async () => {
    const h = await add('Strict');
    for (const [field, body] of [
      ['name', { name: ' ' }],
      ['phone', { phone: 'call me' }],
      ['phone', { phone: '12345678901234567890' }],
      ['lat', { lat: 91, lng: 72 }],
      ['lng', { lat: 21, lng: 200 }],
      ['lng', { lat: 21 }],
      ['type', { type: 'Hotel' }],
      ['specialties', { specialties: [] }],
      ['form', { id: 'other' }],
      ['form', {}],
    ] as const) {
      const { fields } = await call('PUT', `/hospitals/${h.id}`, body, 400);
      assert.ok(fields[field], `${field}: ${JSON.stringify(fields)}`);
    }
    assert.deepEqual((await call('GET', `/hospitals/${h.id}`)).hospital, h);
    await call('PUT', '/hospitals/hosp-none', { name: 'Nobody' }, 404);
    await call('PUT', '/hospitals/%24ne', { name: 'Nobody' }, 400);
  });

  it('deletes only the chosen hospital, and the counters follow', async () => {
    const [keep, gone] = [await add('Keep Me'), await add('Remove Me')];
    const before = (await overview()).metrics;
    assert.equal((await call('DELETE', `/hospitals/${gone.id}`)).deletedCount, 1);
    await call('DELETE', `/hospitals/${gone.id}`, undefined, 404);
    const { metrics, hospitals } = await overview();
    assert.equal(metrics.totalHospitals, before.totalHospitals - 1);
    assert.equal(metrics.pendingHospitals, before.pendingHospitals - 1);
    assert.ok(hospitals.some((h: any) => h.id === keep.id));
    await call('PATCH', `/hospitals/${keep.id}/verify`, { status: 'verified' });
    assert.equal((await overview()).metrics.verifiedHospitals, before.verifiedHospitals + 1);
  });

  it('shows what an import would do, saves nothing, and keeps existing details unless told otherwise', async () => {
    await add('Civil Hospital, Test', { address: 'Original address' });
    const before = (await overview()).metrics.totalHospitals;
    const csvText = csv(
      ['"Civil Hospital, Test",Surat,Changed,0261-1111111', 'Civil Hospital Test,Surat,B,0261-9999999', 'Brand New,Surat,C,0261-8888888', 'Brand New,Surat,C,0261-8888888', ',Surat,D,1'].join('\n'),
    );
    const preview = await call('POST', '/hospitals/bulk-csv/preview', { csvText });
    assert.deepEqual(
      [preview.totalRows, preview.newCount, preview.existingCount, preview.repeatedInFile, preview.possibleDuplicateCount, preview.errorCount],
      [5, 2, 1, 1, 1, 1],
    );
    assert.equal(preview.possibleDuplicates[0].similarTo, 'Civil Hospital, Test');
    assert.equal((await overview()).metrics.totalHospitals, before);

    const address = async () => (await overview()).hospitals.find((h: any) => h.name === 'Civil Hospital, Test').address;
    const done = await call('POST', '/hospitals/bulk-csv', { csvText }, 201);
    assert.deepEqual([done.addedCount, done.updatedCount, done.totalHospitals], [preview.newCount, 0, before + 2]);
    assert.equal(await address(), 'Original address');
    assert.equal((await call('POST', '/hospitals/bulk-csv', { csvText, updateDuplicates: true }, 201)).addedCount, 0);
    assert.equal(await address(), 'Changed');
  });

  it('refuses everyone who is not an admin', async () => {
    const h = await add('Protected');
    const { totalHospitals } = (await overview()).metrics;
    for (const [method, path, body] of [
      ['GET', `/hospitals/${h.id}`],
      ['PUT', `/hospitals/${h.id}`, { name: 'Hacked' }],
      ['DELETE', `/hospitals/${h.id}`],
      ['DELETE', '/hospitals/delete-all', { confirmation: PHRASE, expectedCount: totalHospitals }],
      ['POST', '/hospitals/bulk-csv/preview', { csvText: csv('A B,Surat,C,1') }],
    ] as const) {
      await call(method, path, body, 403, patient);
      assert.equal((await app.request(method, `/api/admin${path}`, { body })).status, 401);
    }
    assert.equal((await overview()).metrics.totalHospitals, totalHospitals);
    assert.equal((await call('GET', `/hospitals/${h.id}`)).hospital.name, 'Protected');
  });

  it('deletes all only with the exact words and the number shown, once, and touches nothing else', async () => {
    const total = (await overview()).metrics.totalHospitals;
    const all = (body: unknown, status: number) => call('DELETE', '/hospitals/delete-all', body, status);
    await all(undefined, 400);
    await all({ expectedCount: total }, 400);
    await all({ confirmation: 'delete all hospitals', expectedCount: total }, 400);
    await all({ confirmation: PHRASE }, 400);
    assert.equal((await all({ confirmation: PHRASE, expectedCount: total - 1 }, 409)).currentCount, total);
    assert.equal((await overview()).metrics.totalHospitals, total);

    const before = await rawDatabase(mongoUrl);
    const answers = await Promise.all(
      [1, 2, 3].map(() =>
        app.request('DELETE', '/api/admin/hospitals/delete-all', { token: admin, body: { confirmation: PHRASE, expectedCount: total } }),
      ),
    );
    assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409, 409]);
    assert.equal(answers.find((a) => a.status === 200)!.body.deletedCount, total);

    const now = await rawDatabase(mongoUrl);
    assert.equal(now.hospitals.length, 0);
    assert.equal(now.audit_logs.length, before.audit_logs.length + 1);
    for (const name of Object.keys(before)) {
      if (!['hospitals', 'audit_logs'].includes(name)) assert.deepEqual(now[name], before[name], `${name} was changed`);
    }
    const { metrics } = await overview();
    assert.deepEqual([metrics.totalHospitals, metrics.verifiedHospitals, metrics.pendingHospitals], [0, 0, 0]);
  });

  it('records who did what, to which hospital, when and to how many', async () => {
    const { auditLogs } = await overview();
    const entry = (action: string) => auditLogs.find((l: any) => l.action === action);
    for (const action of ['HOSPITAL_UPDATE', 'HOSPITAL_DELETE', 'HOSPITAL_DELETE_ALL', 'HOSPITAL_BULK_IMPORT', 'HOSPITAL_VERIFICATION']) {
      assert.equal(entry(action)?.actorId, adminId, action);
      assert.ok(Date.parse(entry(action).timestamp));
    }
    assert.match(entry('HOSPITAL_DELETE').target, /^hosp-/);
    assert.match(entry('HOSPITAL_DELETE').detail, /1 record/);
    assert.match(entry('HOSPITAL_DELETE_ALL').detail, /\(\d+ records\)/);
  });

  it('does not bring the sample hospitals back after a restart', async () => {
    await app.stop({ keepDatabase: true });
    app = await startApp({ mongoUrl });
    admin = await signIn();
    adminId = JSON.parse(Buffer.from(admin.split('.')[0], 'base64url').toString()).userId;
    assert.equal((await overview()).metrics.totalHospitals, 0);
    assert.equal((await call('POST', '/hospitals/bulk-csv', { csvText: csv('Fresh Start,Surat,A,1') }, 201)).totalHospitals, 1);
  });
});

it('searches and filters the list', () => {
  const h = (name: string, district: string, type: string, verificationStatus: string) => ({ name, district, type, verificationStatus }) as never;
  const list = [h('Civil Hospital', 'Surat', 'Government', 'verified'), h('City Care', 'Surat', 'Private', 'pending'), h('Civil Clinic', 'Anand', 'Private', 'pending')];
  const names = (filter: object) => filterHospitals(list, { ...NO_FILTER, ...filter }).map((x) => x.name);
  assert.equal(names({}).length, 3);
  assert.deepEqual(names({ search: ' hosp CIVIL ' }), ['Civil Hospital']);
  assert.deepEqual(names({ district: 'Surat', type: 'Private' }), ['City Care']);
  assert.deepEqual(names({ status: 'pending', search: 'civil' }), ['Civil Clinic']);
});
