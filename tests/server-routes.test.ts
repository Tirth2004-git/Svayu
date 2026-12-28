import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp, type TestApp } from './helpers.ts';

describe('server routes', () => {
  let app: TestApp;

  before(async () => {
    app = await startApp();
  });
  after(() => app?.stop());

  it('reports health', async () => {
    const res = await app.request('GET', '/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
  });

  it('lists districts', async () => {
    const res = await app.request('GET', '/api/meta/districts');
    assert.equal(res.status, 200);
    assert.ok(res.body.districts.includes('Ahmedabad'));
  });

  it('filters hospitals by district', async () => {
    const { token } = await app.registerPatient();
    const res = await app.request('GET', '/api/hospitals?district=Ahmedabad', { token });
    assert.equal(res.status, 200);
    assert.ok(res.body.hospitals.length > 0);
    assert.ok(res.body.hospitals.every((h: { district: string }) => h.district === 'Ahmedabad'));
  });

  it('registers and signs in a patient', async () => {
    const { email, password } = await app.registerPatient();
    const res = await app.request('POST', '/api/auth/login', { body: { email, password } });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.email, email);
    assert.equal(res.body.user.role, 'patient');
    assert.ok(res.body.token);
    assert.doesNotMatch(JSON.stringify(res.body), /passwordHash|passwordSalt/);
  });

  it('rejects a wrong password, a duplicate email and an invalid email', async () => {
    const { email, password } = await app.registerPatient();
    const wrong = await app.request('POST', '/api/auth/login', { body: { email, password: 'wrong-password' } });
    assert.equal(wrong.status, 401);
    const duplicate = await app.request('POST', '/api/auth/register', { body: { name: 'Again', email, password } });
    assert.equal(duplicate.status, 409);
    const invalid = await app.request('POST', '/api/auth/register', {
      body: { name: 'Someone', email: 'not-an-email', password },
    });
    assert.equal(invalid.status, 400);
  });

  it("keeps one patient's readings out of another patient's dashboard", async () => {
    const first = await app.registerPatient();
    const second = await app.registerPatient();
    const saved = await app.request('POST', '/api/vitals', {
      token: first.token,
      body: { type: 'heart_rate', value: 72, unit: 'bpm' },
    });
    assert.equal(saved.status, 201);

    const own = await app.request('GET', '/api/patient/dashboard', { token: first.token });
    assert.deepEqual(
      own.body.vitals.map((v: { value: number }) => v.value),
      [72],
    );
    const other = await app.request('GET', '/api/patient/dashboard', { token: second.token });
    assert.deepEqual(other.body.vitals, []);

    const removal = await app.request('DELETE', `/api/vitals/${saved.body.vital.id}`, { token: second.token });
    assert.equal(removal.status, 404);
  });

  it('rejects an invalid reading', async () => {
    const { token } = await app.registerPatient();
    const res = await app.request('POST', '/api/vitals', {
      token,
      body: { type: 'heart_rate', value: -5, unit: 'bpm' },
    });
    assert.equal(res.status, 400);
  });

  it('allows only an admin into the admin overview', async () => {
    const { token } = await app.registerPatient();
    const anonymous = await app.request('GET', '/api/admin/overview');
    assert.ok([401, 403].includes(anonymous.status));
    const patient = await app.request('GET', '/api/admin/overview', { token });
    assert.equal(patient.status, 403);

    const wrong = await app.request('POST', '/api/admin/login', { body: { passcode: 'wrong' } });
    assert.equal(wrong.status, 401);
    const login = await app.request('POST', '/api/admin/login', { body: { passcode: 'test-admin-passcode' } });
    assert.equal(login.status, 200);
    const admin = await app.request('GET', '/api/admin/overview', { token: login.body.token });
    assert.equal(admin.status, 200);
  });

  it('ignores a session token that was changed', async () => {
    const { token } = await app.registerPatient();
    const [, signature] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify({ userId: 'admin-root', role: 'admin', name: 'x', email: 'x', exp: Date.now() + 60_000 }),
    ).toString('base64url');
    const res = await app.request('GET', '/api/admin/overview', { token: `${forged}.${signature}` });
    assert.ok([401, 403].includes(res.status));
  });
});
