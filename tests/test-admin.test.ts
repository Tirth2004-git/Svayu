/** The passcode, the first-run claim and the test admin from .env were replaced by the Super Admin account. */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { rawDatabase, startApp, type TestApp } from './helpers.ts';

const PASSWORD = 'Test-Passw0rd-123';

describe('the earlier ways to become an admin', () => {
  let app: TestApp;
  before(async () => {
    app = await startApp({
      env: {
        NODE_ENV: 'test', OTP_LOG_TO_CONSOLE: 'true', DISABLE_HMR: 'true',
        SVAYU_BOOTSTRAP_ADMIN_ENABLED: 'false',
        ADMIN_PASSCODE: 'an-old-admin-passcode',
        TEST_ADMIN_EMAIL: 'admin@gmail.com',
        TEST_ADMIN_PASSWORD_HASH: `${'0'.repeat(32)}.v2:${'0'.repeat(128)}`,
      },
    });
  });
  after(() => app?.stop());

  it('are gone, also with their old settings, and the server says so without their values', async () => {
    const { token } = await app.registerPatient();
    for (const [path, body] of [['login', { passcode: 'an-old-admin-passcode' }], ['claim', { passcode: 'a-brand-new-passcode' }], ['status', {}]] as const) {
      assert.equal((await app.request('POST', `/api/admin/${path}`, { body })).status, 401, path);
      assert.equal((await app.request('POST', `/api/admin/${path}`, { body, token })).status, 403, path);
    }
    assert.equal((await app.request('POST', '/api/auth/login', { body: { email: 'admin@gmail.com', password: 'admin123' } })).status, 401);
    assert.match(app.output(), /ADMIN_PASSCODE, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD_HASH no longer used/);
    assert.match(app.output(), /super_admin_missing/);
    assert.doesNotMatch(app.output(), /an-old-admin-passcode/);
    const { users, settings } = await rawDatabase(app.mongoUrl);
    assert.ok(users.every((u) => u.role === 'user'));
    assert.ok(settings.every((s) => s._id !== 'admin-credential'));
  });

  it('keep everyone else out of the admin dashboard', async () => {
    const patient = await app.registerPatient();
    const doctor = await app.request('POST', '/api/auth/register', {
      body: { name: 'Doc', email: 'doc@example.com', password: PASSWORD, role: 'doctor', registrationNumber: 'R1' },
    });
    for (const [token, expected] of [[undefined, 401], ['made-up', 401], [patient.token, 403], [doctor.body.token, 403]] as const) {
      assert.equal((await app.request('GET', '/api/admin/overview', { token })).status, expected);
    }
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
});
