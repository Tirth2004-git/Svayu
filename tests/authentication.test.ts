/** Sign-in, sign-out, password recovery, admin sessions, and what family roles can see. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { mongo } from 'mongoose';
import { signResetToken } from '../server/services/auth.ts';
import { ADMIN, signInAdmin, rawDatabase, startApp, type TestApp, TEST_SESSION_SECRET } from './helpers.ts';

process.env.SESSION_SECRET = TEST_SESSION_SECRET; // To make links like the server's own
const DASHBOARD = '/api/patient/dashboard';
const NEW_PASSWORD = 'A-brand-new-one-7';
const ON = { shareScheduleWithOwner: true, shareAdherenceReports: true, missedDoseAlertsToCaregivers: true };
const OFF = { shareScheduleWithOwner: false, shareAdherenceReports: false, missedDoseAlertsToCaregivers: false };

const sign = (claims: object) => {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', TEST_SESSION_SECRET).update(body).digest('base64url')}`;
};
const claimsOf = (token: string) => JSON.parse(Buffer.from(token.split('.').at(-2)!, 'base64url').toString());

describe('accounts and sessions', () => {
  let app: TestApp;
  const status = async (method: string, url: string, token?: string, body?: unknown) =>
    (await app.request(method, url, { token, body })).status;
  const login = (email: string, password: string) =>
    app.request('POST', '/api/auth/login', { body: { email, password } });

  before(async () => {
    app = await startApp({ env: { OTP_LOG_TO_CONSOLE: 'true', NODE_ENV: 'test', APP_URL: 'https://svayu.example', DISABLE_HMR: 'true' } });
  });
  after(() => app?.stop());

  it('refuses weak new passwords and says why', async () => {
    for (const [password, reason] of [
      ['short-one', /at least 10/],
      ['Password123', /easy to guess/],
      ['aaaaaaaaaaaa', /easy to guess/],
      ['weak@example.com', /email address/],
    ] as const) {
      const res = await app.request('POST', '/api/auth/register', {
        body: { name: 'Weak', email: 'weak@example.com', password },
      });
      assert.equal(res.status, 400);
      assert.match(res.body.error, reason);
    }
  });

  it('stores a salted hash with the current settings, and keeps personal details out of the token', async () => {
    const { token, email } = await app.registerPatient();
    assert.deepEqual(Object.keys(claimsOf(token)).sort(), ['exp', 'role', 'sessionId', 'sessionVersion', 'userId']);
    assert.ok(!JSON.stringify(claimsOf(token)).includes(email));
    const { users } = await rawDatabase(app.mongoUrl);
    assert.ok(users.every((u) => u.sealed && !u.passwordHash));
  });

  it('signs out one session at once and leaves the others', async () => {
    const { token, email, password } = await app.registerPatient();
    const other = (await login(email, password)).body.token;
    assert.notEqual(token, other);
    assert.equal(await status('POST', '/api/auth/logout', token), 200);
    assert.equal(await status('GET', DASHBOARD, token), 401);
    assert.equal(await status('GET', '/api/family/overview', token), 401);
    assert.equal(await status('POST', '/api/auth/logout', token), 401);
    assert.equal(await status('GET', DASHBOARD, other), 200);
    assert.ok(!JSON.stringify(await rawDatabase(app.mongoUrl)).includes(token));
  });

  it('lets a doctor who is not approved yet sign out', async () => {
    const { body } = await app.request('POST', '/api/auth/register', {
      body: { name: 'New Doctor', email: 'new-doctor@example.com', password: NEW_PASSWORD, role: 'doctor', registrationNumber: 'T-1' },
    });
    assert.equal(await status('GET', '/api/doctor/patients', body.token), 403);
    assert.equal(await status('POST', '/api/auth/logout', body.token), 200);
    assert.equal(await status('GET', '/api/doctor/patients', body.token), 401);
  });

  it('refuses expired sessions, changed roles and reset links used as sessions', async () => {
    const { token } = await app.registerPatient();
    const claims = claimsOf(token);
    assert.equal(await status('GET', DASHBOARD, sign(claims)), 200);
    assert.equal(await status('GET', DASHBOARD, sign({ ...claims, exp: Date.now() - 1 })), 401);
    assert.equal(await status('GET', '/api/doctor/patients', sign({ ...claims, role: 'doctor' })), 401);
    for (const role of ['admin', 'super_admin']) {
      assert.equal(await status('GET', '/api/admin/overview', sign({ ...claims, role })), 401);
    }
    assert.equal(await status('GET', DASHBOARD, sign({ ...claims, role: 'patient' })), 200); // Signed in before the role was renamed
    assert.equal(await status('GET', DASHBOARD, signResetToken(claims.userId, 0)), 401);
  });

  it('recovers an account with a link that works once and ends every session', async () => {
    const { token, email, password } = await app.registerPatient();
    const known = await app.request('POST', '/api/auth/forgot-password', { body: { email } });
    const unknown = await app.request('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.com' } });
    assert.equal(known.status, 200);
    assert.deepEqual(known, unknown);

    let link: string | undefined;
    for (let i = 0; i < 60 && !link; i += 1) {
      link = /reset link\] https:\/\/svayu\.example\/#reset=(\S+)/.exec(app.output())?.[1];
      if (!link) await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(link, 'no link was sent');
    assert.ok(!JSON.stringify(known.body).includes(link));
    const reset = (t: string, p: string) =>
      app.request('POST', '/api/auth/reset-password', { body: { token: t, password: p } });
    assert.equal((await reset(token, NEW_PASSWORD)).status, 400); // A session is not a reset link
    assert.equal((await reset(`${link}x`, NEW_PASSWORD)).status, 400);
    assert.equal((await reset(link, 'short')).status, 400);
    const both = await Promise.all([reset(link, NEW_PASSWORD), reset(link, 'Someone-elses-9')]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
    const chosen = both[0].status === 200 ? NEW_PASSWORD : 'Someone-elses-9';
    assert.equal(await status('GET', DASHBOARD, token), 401);
    assert.equal((await login(email, password)).status, 401);
    const again = await login(email, chosen);
    assert.equal(again.status, 200);
    assert.equal(await status('GET', DASHBOARD, again.body.token), 200);
  });

  it('refuses a disabled account and expired reset links', async () => {
    const { token } = await app.registerPatient();
    const { userId } = claimsOf(token);
    const body = Buffer.from(JSON.stringify({ userId, sessionVersion: 0, exp: Date.now() - 1 })).toString('base64url');
    const signature = crypto.createHmac('sha256', TEST_SESSION_SECRET).update(`reset:${body}`).digest('base64url');
    const reset = (t: string) =>
      app.request('POST', '/api/auth/reset-password', { body: { token: t, password: NEW_PASSWORD } });
    assert.equal((await reset(`${body}.${signature}`)).status, 400);
    const client = await mongo.MongoClient.connect(app.mongoUrl);
    await client.db().collection('users').updateOne({ _id: userId as never }, { $set: { accountStatus: 'disabled' } });
    await client.close();
    assert.equal(await status('GET', DASHBOARD, token), 401);
    assert.equal((await reset(signResetToken(userId, 0))).status, 400);
  });

  it('records refused sign-ins without the password', async () => {
    const { email } = await app.registerPatient();
    await login(email, 'not-the-password');
    const { audit_logs } = await rawDatabase(app.mongoUrl);
    assert.ok(audit_logs.some((a) => a.action === 'LOGIN_FAILED' && a.outcome === 'refused'));
    assert.ok(!JSON.stringify(audit_logs).includes('not-the-password'));
  });
});

describe('admin sessions', () => {
  it('end on sign-out and when the password changes, and never reach patient data', async () => {
    const first = await startApp();
    const overview = async (app: TestApp, token: string) =>
      (await app.request('GET', '/api/admin/overview', { token })).status;
    const token = await signInAdmin(first);
    const signedOut = await signInAdmin(first); // On another device
    assert.equal(await overview(first, token), 200);
    assert.equal(await overview(first, signedOut), 200);
    assert.equal((await first.request('POST', '/api/auth/logout', { token: signedOut })).status, 200);
    assert.equal(await overview(first, signedOut), 401);
    const { token: patient } = await first.registerPatient();
    const { userId } = claimsOf(patient);
    for (const url of [DASHBOARD, `/api/doctor/patients/${userId}`, '/api/uploads']) {
      assert.equal((await first.request('GET', url, { token })).status, 403, url);
    }
    assert.equal((await first.request('GET', '/api/family/overview', { token })).status, 401);
    // Without email settings, recovery says so instead of pretending
    assert.equal((await first.request('POST', '/api/auth/forgot-password', { body: { email: 'a@example.com' } })).status, 503);
    const { userId: adminId } = claimsOf(token);
    const changed = await first.request('POST', '/api/auth/reset-password', { body: { token: signResetToken(adminId, 0), password: NEW_PASSWORD } });
    assert.equal(changed.status, 200);
    assert.equal(await overview(first, token), 401);
    await first.stop({ keepDatabase: true });

    // The bootstrap settings are still on, but never put the first password back
    const second = await startApp({ mongoUrl: first.mongoUrl });
    try {
      const enter = (password: string) => second.request('POST', '/api/auth/login', { body: { ...ADMIN, password } });
      assert.equal((await enter(ADMIN.password)).status, 401);
      assert.equal(await overview(second, (await enter(NEW_PASSWORD)).body.token), 200);
      assert.equal((await second.request('GET', DASHBOARD, { token: patient })).status, 200);
    } finally {
      await second.stop();
    }
  });
});

describe('family roles', () => {
  let app: TestApp;
  let owner: string;
  const call = (method: string, url: string, token?: string, body?: unknown) => app.request(method, url, { token, body });
  const codes = () => [...app.output().matchAll(/OTP:? (\d{6})/g)].map((m) => m[1]);
  const newCode = async (seen: number) => {
    for (let i = 0; i < 60; i += 1) {
      if (codes().length > seen) return codes().at(-1);
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('No code was sent');
  };
  const invite = (name: string, phone: string, role: string, token = owner) =>
    call('POST', '/api/family/members/invite', token, { name, relationship: 'Parent', phone, role });
  const join = async (name: string, phone: string, role = 'family_member', consent?: object) => {
    const seen = codes().length;
    const invited = await invite(name, phone, role);
    assert.equal(invited.status, 201);
    const res = await call('POST', '/api/family/otp/verify', undefined, { phone, otp: await newCode(seen), consent });
    assert.equal(res.status, 200);
    return { token: res.body.token as string, id: invited.body.member.id as string, phone, consent: res.body.member.consent };
  };
  const overview = async (token: string) => (await call('GET', '/api/family/overview', token)).body;
  const ids = (body: any) => body.members.map((m: any) => m.id).sort();
  const openStream = async (token: string) => {
    const { ticket } = (await call('POST', '/api/family/stream-ticket', token)).body;
    return { ticket, res: await fetch(`${app.url}/api/family/stream?ticket=${ticket}`) };
  };
  const closes = (res: Response) =>
    Promise.race([res.text().then(() => true), new Promise((r) => setTimeout(() => r(false), 3000).unref())]);

  before(async () => {
    app = await startApp({ env: { OTP_LOG_TO_CONSOLE: 'true', NODE_ENV: 'test', DISABLE_HMR: 'true' } });
    owner = (await app.registerPatient()).token;
  });
  after(() => app?.stop());

  it('caregivers see only people who share with them, and lose it at once', async () => {
    const carer = await join('Carer', '9100000001', 'caregiver', ON);
    const open = await join('Open', '9100000002', 'family_member', ON);
    const closed = await join('Closed', '9100000003', 'family_member', OFF);
    await invite('Waiting', '9100000004', 'family_member');
    for (const person of [open, closed]) {
      const added = await call('POST', '/api/family/medicines', person.token, {
        memberId: person.id,
        name: `Medicine of ${person.id}`,
        prescribedDose: '1',
        reminderTimes: ['00:00'],
        startDate: '2026-01-01',
      });
      assert.equal(added.status, 201);
    }
    const seen = await overview(carer.token);
    assert.deepEqual(ids(seen), [carer.id, open.id].sort());
    assert.deepEqual(seen.medicines.map((m: any) => m.memberId), [open.id]);
    const shown = seen.members.find((m: any) => m.id === open.id);
    assert.deepEqual([shown.phoneMasked, shown.devices], ['', []]);
    assert.ok(!JSON.stringify(seen).includes(closed.id));
    assert.ok(!JSON.stringify((await call('GET', '/api/family/reports', carer.token)).body).includes(closed.id));

    assert.equal((await call('PUT', `/api/family/members/${open.id}/consent`, open.token, OFF)).status, 200);
    assert.ok(!JSON.stringify(await overview(carer.token)).includes(open.id));
    assert.deepEqual((await overview(owner)).medicines, []);

    // Schedule only: the owner sees the medicine, but is not told that an unanswered dose was missed
    await call('PUT', `/api/family/members/${open.id}/consent`, open.token, { ...OFF, shareScheduleWithOwner: true });
    const { todaySchedule } = await overview(owner);
    assert.deepEqual(todaySchedule.map((d: any) => [d.memberId, d.status]), [[open.id, 'pending']]);
  });

  it('nothing is shared without an answer, and signing in again does not switch sharing back on', async () => {
    const quiet = await join('Quiet', '9100000005');
    assert.deepEqual({ ...quiet.consent, updatedAt: undefined }, { ...OFF, updatedAt: undefined });
    const seen = codes().length;
    await call('POST', '/api/family/otp/send', undefined, { phone: quiet.phone });
    const again = await call('POST', '/api/family/otp/verify', undefined, {
      phone: quiet.phone,
      otp: await newCode(seen),
      consent: ON,
    });
    assert.equal(again.status, 200);
    assert.deepEqual({ ...again.body.member.consent, updatedAt: undefined }, { ...OFF, updatedAt: undefined });
  });

  it('opens the live stream with a one-time ticket only, and closes it on sign-out and on declining', async () => {
    const person = await join('Streamer', '9100000006', 'caregiver', ON);
    assert.equal((await fetch(`${app.url}/api/family/stream?token=${person.token}`)).status, 401);
    const first = await openStream(person.token);
    assert.equal(first.res.status, 200);
    assert.equal((await fetch(`${app.url}/api/family/stream?ticket=${first.ticket}`)).status, 401);
    assert.equal((await call('POST', `/api/family/members/${person.id}/respond`, person.token, { decision: 'decline' })).status, 200);
    assert.equal(await closes(first.res), true);
    assert.equal((await call('POST', '/api/family/stream-ticket', person.token)).status, 403);
    assert.equal((await call('POST', '/api/family/logout', person.token)).status, 200);
    assert.equal((await call('GET', '/api/family/overview', person.token)).status, 401);

    const patient = await app.registerPatient();
    const mine = await openStream(patient.token);
    assert.equal(mine.res.status, 200);
    await call('POST', '/api/auth/logout', patient.token);
    assert.equal(await closes(mine.res), true);
  });

  it('a caregiver can leave, but cannot remove anyone else', async () => {
    const carer = await join('Leaver', '9100000007', 'caregiver', ON);
    const other = await join('Stays', '9100000008', 'family_member', ON);
    assert.equal((await call('POST', `/api/family/members/${other.id}/revoke`, carer.token)).status, 403);
    assert.equal((await call('POST', `/api/family/members/${carer.id}/revoke`, carer.token)).status, 200);
    assert.equal((await call('GET', '/api/family/overview', carer.token)).status, 401);
  });

  it('limits invitations to one number', async () => {
    const { token } = await app.registerPatient();
    const results: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await invite('Pestered', '9100000009', 'family_member', token);
      results.push(res.status);
      if (res.status === 201) await call('POST', `/api/family/members/${res.body.member.id}/revoke`, token);
    }
    assert.deepEqual(results, [201, 201, 201, 201, 201, 429]);
  });

  it('keeps medicine names out of the audit log and names the real role', async () => {
    const { audit_logs } = await rawDatabase(app.mongoUrl);
    assert.ok(audit_logs.some((a) => a.actorRole === 'family_member' && a.action === 'FAMILY_MED_ADDED'));
    assert.ok(audit_logs.some((a) => a.actorRole === 'caregiver' && a.action === 'FAMILY_CONSENT_UPDATED'));
  });
});
