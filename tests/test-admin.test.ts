import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { testAdminHash } from '../server/services/testAdmin.ts';
import { rawDatabase, startApp, type TestApp } from './helpers.ts';

const EMAIL = 'admin@gmail.com';
const PASSWORD = 'admin123';

describe('temporary test admin', () => {
  let env: Record<string, string>;
  let app: TestApp;
  const login = (on: TestApp, password = PASSWORD, email = EMAIL) =>
    on.request('POST', '/api/auth/login', { body: { email, password } });
  before(async () => {
    env = { TEST_ADMIN_EMAIL: EMAIL, TEST_ADMIN_PASSWORD_HASH: await testAdminHash(PASSWORD) };
    app = await startApp({ env: { ...env, NODE_ENV: 'test', OTP_LOG_TO_CONSOLE: 'true', DISABLE_HMR: 'true', ADMIN_PASSCODE: '' } });
  });
  after(() => app?.stop());

  it('signs in with email and password, without a code, and opens the admin routes', async () => {
    const { status, body } = await login(app, PASSWORD, 'Admin@Gmail.com');
    assert.deepEqual([status, body.user.role], [200, 'admin']);
    for (const route of ['/api/admin/overview', '/api/admin/doctors']) {
      assert.equal((await app.request('GET', route, { token: body.token })).status, 200, route);
    }
    assert.equal((await app.request('GET', '/api/patient/dashboard', { token: body.token })).status, 403);
    assert.doesNotMatch(app.output(), /OTP/);
    await app.request('POST', '/api/admin/logout', { token: body.token, body: {} });
    assert.equal((await app.request('GET', '/api/admin/overview', { token: body.token })).status, 401);
  });

  it('refuses wrong details with one message, and records it without the password', async () => {
    const wrong = await login(app, 'admin1234');
    const unknown = await login(app, PASSWORD, 'other@gmail.com');
    assert.deepEqual([wrong.status, unknown.status], [401, 401]);
    assert.deepEqual(wrong.body, unknown.body);
    const { audit_logs } = await rawDatabase(app.mongoUrl);
    assert.ok(audit_logs.some((l) => l.action === 'ADMIN_LOGIN_FAILED'));
    assert.doesNotMatch(app.output(), /admin123/);
  });

  it('keeps everyone else out of the admin dashboard', async () => {
    const patient = await app.registerPatient();
    const doctor = await app.request('POST', '/api/auth/register', {
      body: { name: 'Doc', email: 'doc@example.com', password: 'Test-Passw0rd-123', role: 'doctor', registrationNumber: 'R1' },
    });
    for (const [token, expected] of [[undefined, 401], ['made-up', 401], [patient.token, 403], [doctor.body.token, 403]] as const) {
      assert.equal((await app.request('GET', '/api/admin/overview', { token })).status, expected);
    }
  });

  it('nobody can register as an admin or take the admin’s email', async () => {
    const register = (body: object) =>
      app.request('POST', '/api/auth/register', { body: { name: 'Mallory', password: 'Test-Passw0rd-123', ...body } });
    assert.equal((await register({ email: 'm@example.com', role: 'admin' })).status, 400);
    assert.equal((await register({ email: EMAIL })).status, 409);
    const { users } = await rawDatabase(app.mongoUrl);
    assert.ok(users.every((u) => u.role !== 'admin'));
  });

  it('family members still need their code', async () => {
    const owner = await app.registerPatient();
    const phone = '9876512345';
    await app.request('POST', '/api/family/members/invite', {
      token: owner.token,
      body: { name: 'Mother', relationship: 'Mother', phone },
    });
    const verify = (otp: string) => app.request('POST', '/api/family/otp/verify', { body: { phone, otp } });
    for (let i = 0; i < 40 && !/OTP \d{6}/.test(app.output()); i += 1) await new Promise((r) => setTimeout(r, 50));
    const code = /OTP (\d{6})/.exec(app.output())![1];
    assert.equal((await verify(code === '111111' ? '222222' : '111111')).status, 401);
    assert.equal((await verify(code)).status, 200);
  });

  it('does not work through a proxy', async () => {
    const res = await fetch(`${app.url}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '127.0.0.1' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    assert.equal(res.status, 401);
  });

  it('is switched off in production, and so are its open sessions', async () => {
    const { token } = (await login(app)).body;
    const production = await startApp({ env });
    try {
      assert.equal((await login(production)).status, 401);
      assert.equal((await production.request('GET', '/api/admin/overview', { token })).status, 401);
      assert.equal((await production.request('GET', '/api/admin/status')).body.emailLogin, false);
    } finally {
      await production.stop();
    }
  });
});
