/**
 * Runs the real server on a throwaway copy of the app and checks who can reach what.
 * Run with: npm test -- tests/access-control.test.ts
 */
import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ADMIN, BOOTSTRAP, dropDatabase, newDatabaseUrl, TEST_KEY, TEST_SESSION_SECRET } from './helpers.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const OLD_STORE_MARKER = 'old-health-records';
const PUBLIC = new Set([
  'GET /api/health',
  'GET /api/meta/districts',
  'GET /api/hospitals',
  'POST /api/auth/register',
  'POST /api/auth/register/resend',
  'POST /api/auth/register/verify',
  'POST /api/auth/login',
  'POST /api/auth/forgot-password',
  'POST /api/auth/reset-password',
  'POST /api/auth/refresh', // Checked by its cookie instead (see persistent-sessions.test.ts)
  'POST /api/family/otp/send',
  'POST /api/family/otp/verify',
  // Checked by device address or one-time token instead (see push-reminders.test.ts)
  'GET /api/push/config',
  'POST /api/push/action',
  'POST /api/push/renew',
  'POST /api/push/unsubscribe',
]);

const cleanup: Array<() => Promise<void>> = [];
after(async () => {
  for (const fn of cleanup) await fn();
});

function startServer(port: number, env: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svayu-test-'));
  for (const item of [
    'server',
    'server.ts',
    'public',
    'src',
    'index.html',
    'vite.config.ts',
    'package.json',
    'tsconfig.json',
  ]) {
    fs.cpSync(path.join(ROOT, item), path.join(dir, item), { recursive: true });
  }
  // A junction, because Windows allows ordinary links only to administrators. Elsewhere the type is ignored.
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  // What an earlier version of the app left behind. It must not be downloadable.
  fs.mkdirSync(path.join(dir, 'data'));
  fs.writeFileSync(path.join(dir, 'data/clinexa-store.json'), JSON.stringify({ marker: OLD_STORE_MARKER }));
  const mongoUrl = newDatabaseUrl();
  const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      PORT: String(port),
      DISABLE_HMR: 'true',
      MONGO_URL: mongoUrl,
      SESSION_SECRET: TEST_SESSION_SECRET,
      HEALTH_DATA_ENCRYPTION_KEY: TEST_KEY,
      ...env,
    },
  });
  const server = { base: `http://127.0.0.1:${port}`, log: '', dir };
  child.stdout?.on('data', (d) => (server.log += d));
  child.stderr?.on('data', (d) => (server.log += d));
  cleanup.push(async () => {
    const exited = new Promise((resolve) => child.once('exit', resolve));
    if (child.exitCode === null && child.kill()) await exited;
    await dropDatabase(mongoUrl);
    fs.unlinkSync(path.join(dir, 'node_modules')); // Only the link, so the real packages can never be removed
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return server;
}

async function waitReady(server: { base: string; log: string }) {
  for (let i = 0; i < 150; i += 1) {
    if (
      await fetch(`${server.base}/api/health`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server did not start:\n${server.log}`);
}

const dev = startServer(4311, { OTP_LOG_TO_CONSOLE: 'true', ...BOOTSTRAP });
const prod = startServer(4312, { NODE_ENV: 'production', OTP_LOG_TO_CONSOLE: 'true' });

async function call(method: string, url: string, token?: string, body?: unknown, base = dev.base) {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = {};
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, text, json };
}

function allRoutes(): string[] {
  const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const find = (src: string, obj: string, prefix: string) =>
    [...src.matchAll(new RegExp(`\\b${obj}\\.(get|post|put|patch|delete)\\(\\s*'([^'*]+)'`, 'g'))].map(
      (m) => `${m[1].toUpperCase()} ${prefix}${m[2].replace(/:\w+/g, 'some-id')}`,
    );
  return [
    ...fs
      .readdirSync(path.join(ROOT, 'server/routes'))
      .flatMap((f) => find(read(`server/routes/${f}`), 'router', '/api')),
    ...find(read('server/family.ts'), 'router', '/api/family'),
    ...find(read('server/push.ts'), 'router', '/api/push'),
    ...['report', 'prescription', 'profile', 'attachment'].map((kind) => `POST /api/uploads/${kind}`),
  ];
}

async function register(name: string, role: 'user' | 'doctor' = 'user') {
  const res = await call('POST', '/api/auth/register', undefined, {
    name,
    email: `${name.toLowerCase()}@example.test`,
    password: 'test-password',
    role,
    ...(role === 'doctor' ? { registrationNumber: 'TEST-1' } : {}),
  });
  assert.equal(res.status, 201, res.text);
  return { token: res.json.token as string, id: res.json.user.id as string };
}

/** Reads the newest code from the dev server console, the only place it appears. */
async function latestOtp(previousCount: number): Promise<string> {
  for (let i = 0; i < 50; i += 1) {
    const codes = [...dev.log.matchAll(/OTP:? (\d{6})/g)];
    if (codes.length > previousCount) return codes[codes.length - 1][1];
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('No OTP was issued');
}
const otpCount = () => [...dev.log.matchAll(/OTP:? (\d{6})/g)].length;

async function joinFamily(ownerToken: string, name: string, phone: string, role = 'family_member') {
  const n = otpCount();
  const invite = await call('POST', '/api/family/members/invite', ownerToken, {
    name,
    relationship: 'Parent',
    phone,
    role,
  });
  assert.equal(invite.status, 201, invite.text);
  const otp = await latestOtp(n);
  assert.ok(!invite.text.includes(otp), 'invite response contains the code');
  const res = await call('POST', '/api/family/otp/verify', undefined, {
    phone,
    otp,
    consent: { shareScheduleWithOwner: true, shareAdherenceReports: true, missedDoseAlertsToCaregivers: false },
  });
  assert.equal(res.status, 200, res.text);
  return { token: res.json.token as string, id: invite.json.member.id as string };
}

const streamTicket = async (token: string) =>
  (await call('POST', '/api/family/stream-ticket', token)).json.ticket as string;

let alice: { token: string; id: string };
let bob: { token: string; id: string };
let doctor: { token: string; id: string };
let adminToken: string;

before(async () => {
  await Promise.all([waitReady(dev), waitReady(prod)]);
  alice = await register('Alice');
  bob = await register('Bob');
  doctor = await register('Drtest', 'doctor');
  adminToken = (await call('POST', '/api/auth/login', undefined, ADMIN)).json.token;
});

test('every non-public route refuses a caller with no login or a forged token', async () => {
  const routes = allRoutes().filter((r) => !PUBLIC.has(r));
  assert.ok(routes.length > 75, `only found ${routes.length} routes`);
  const forged = `${Buffer.from(JSON.stringify({ userId: alice.id, role: 'patient', exp: Date.now() + 1e9 })).toString('base64url')}.${'x'.repeat(43)}`;
  for (const route of routes) {
    const [method, url] = route.split(' ');
    for (const token of [undefined, forged, `fam.${forged}`]) {
      const res = await call(method, url, token, method === 'GET' ? undefined : {});
      assert.equal(res.status, 401, `${route} returned ${res.status}`);
    }
  }
  console.log(`checked ${routes.length} protected routes`);
});

test('unusual spellings of a path do not get past the guard', async () => {
  for (const url of [
    '/API/patient/dashboard',
    '/api/Patient/Dashboard',
    '/api/patient/dashboard/',
    '/api//patient/dashboard',
    '/api/family/overview/',
    '/api/Family/overview',
    '/api/family/overview?token=x',
    '/api/doctor/patients/',
    '/api/hospitals/../patient/dashboard',
    '/api/%70atient/dashboard',
  ]) {
    assert.equal((await call('GET', url)).status, 401, url);
  }
});

test('each role is kept out of the other areas', async () => {
  assert.equal((await call('GET', '/api/doctor/patients', alice.token)).status, 403);
  assert.equal((await call('GET', '/api/admin/overview', alice.token)).status, 403);
  assert.equal((await call('GET', '/api/patient/dashboard', doctor.token)).status, 403);
  assert.equal((await call('GET', '/api/patient/dashboard', adminToken)).status, 403);
  assert.equal((await call('GET', '/api/family/overview', doctor.token)).status, 401);
});

test('patients only see and delete their own records', async () => {
  const added = await call('POST', '/api/vitals', alice.token, { type: 'heart_rate', value: 71, unit: 'bpm' });
  assert.equal(added.status, 201, added.text);
  const mine = await call('GET', '/api/patient/dashboard', alice.token);
  assert.equal(mine.json.vitals.length, 1);
  assert.equal((await call('GET', '/api/patient/dashboard', bob.token)).json.vitals.length, 0);
  assert.equal((await call('DELETE', `/api/vitals/${added.json.vital.id}`, bob.token)).status, 404);
  const fake = await call('POST', '/api/vitals', alice.token, {
    type: 'heart_rate',
    value: 71,
    unit: 'bpm',
    source: 'doctor_entered',
  });
  assert.equal(fake.status, 403);
});

test('a doctor needs admin approval, the patient’s grant and the patient’s consent', async () => {
  const record = `/api/doctor/patients/${alice.id}`;
  const bp = { type: 'blood_pressure', value: 120, valueSecondary: 80, unit: 'mmHg' };
  assert.equal((await call('GET', '/api/doctor/patients', doctor.token)).status, 403);
  assert.equal((await call('POST', '/api/patient/doctors', alice.token, { email: 'drtest@example.test' })).status, 404);

  assert.equal(
    (await call('PATCH', `/api/admin/doctors/${doctor.id}`, adminToken, { status: 'approved' })).status,
    200,
  );
  assert.equal((await call('GET', record, doctor.token)).status, 403);
  assert.equal((await call('POST', `${record}/vitals`, doctor.token, bp)).status, 403);

  assert.equal((await call('POST', '/api/patient/doctors', alice.token, { email: 'drtest@example.test', switchOnConsents: true })).status, 201);
  assert.equal((await call('GET', record, doctor.token)).status, 200);
  assert.equal((await call('GET', `/api/doctor/patients/${bob.id}`, doctor.token)).status, 403);
  const entry = await call('POST', `${record}/vitals`, doctor.token, bp);
  assert.equal(entry.status, 201, entry.text);
  assert.equal(entry.json.vital.enteredBy, 'Drtest');

  await call('PUT', '/api/patient/profile', alice.token, { doctorAccessConsent: false });
  assert.equal((await call('GET', record, doctor.token)).status, 403);
  await call('PUT', '/api/patient/profile', alice.token, { doctorAccessConsent: true });
  assert.equal((await call('DELETE', `/api/patient/doctors/${doctor.id}`, alice.token)).status, 200);
  assert.equal((await call('GET', record, doctor.token)).status, 403);
});

test('family codes never appear in a response, and do not reveal who is a member', async () => {
  const phone = '9000000001';
  const invite = await call('POST', '/api/family/members/invite', alice.token, {
    name: 'Member One',
    relationship: 'Parent',
    phone,
  });
  assert.equal(invite.status, 201);
  assert.equal(invite.json.smsSent, false);
  const n = otpCount();
  const known = await call('POST', '/api/family/otp/send', undefined, { phone });
  const code = await latestOtp(n);
  const unknown = await call('POST', '/api/family/otp/send', undefined, { phone: '9000000099' });
  for (const res of [invite, known]) {
    assert.ok(!res.text.includes(code) && !('previewOtp' in res.json));
    assert.ok(!/\b\d{6}\b/.test(res.text), 'response contains a six-digit number');
  }
  assert.deepEqual([known.status, known.json], [unknown.status, unknown.json]);
  const wrong = code === '000000' ? '111111' : '000000';
  const badKnown = await call('POST', '/api/family/otp/verify', undefined, { phone, otp: wrong });
  const badUnknown = await call('POST', '/api/family/otp/verify', undefined, { phone: '9000000099', otp: wrong });
  assert.equal(badKnown.status, 401);
  assert.deepEqual(badKnown.json, badUnknown.json);
  for (let i = 0; i < 4; i += 1) await call('POST', '/api/family/otp/send', undefined, { phone });
  assert.equal((await call('POST', '/api/family/otp/send', undefined, { phone })).status, 429);
});

test('family members keep control of their consent, and lose access when revoked', async () => {
  const member = await joinFamily(alice.token, 'Member Two', '9000000002');
  const caregiver = await joinFamily(alice.token, 'Carer', '9000000003', 'caregiver');
  const off = { shareScheduleWithOwner: false, shareAdherenceReports: false, missedDoseAlertsToCaregivers: false };
  const on = { shareScheduleWithOwner: true, shareAdherenceReports: true, missedDoseAlertsToCaregivers: true };
  const consent = `/api/family/members/${member.id}/consent`;

  assert.equal((await call('GET', '/api/family/overview', member.token)).status, 200);
  assert.equal((await call('GET', '/api/patient/dashboard', member.token)).status, 401);
  const medicine = {
    memberId: member.id,
    name: 'Shared medicine',
    prescribedDose: '1',
    reminderTimes: ['08:00'],
    startDate: '2026-01-01',
  };
  assert.equal((await call('POST', '/api/family/medicines', member.token, medicine)).status, 201);
  const shown = async (token: string) =>
    (await call('GET', '/api/family/overview', token)).json.medicines.map((m: { name: string }) => m.name);
  assert.deepEqual(await shown(alice.token), ['Shared medicine']);
  assert.equal((await call('PUT', consent, member.token, off)).status, 200);
  assert.deepEqual([await shown(alice.token), await shown(caregiver.token)], [[], []]);
  assert.deepEqual(await shown(member.token), ['Shared medicine']);
  assert.equal((await call('PUT', consent, alice.token, on)).status, 403);
  assert.equal((await call('PUT', consent, caregiver.token, on)).status, 403);
  assert.equal((await call('PUT', consent, bob.token, on)).status, 404);

  const stream = await fetch(`${dev.base}/api/family/stream?ticket=${await streamTicket(member.token)}`);
  assert.equal(stream.status, 200);
  assert.equal((await call('GET', `/api/family/overview?token=${encodeURIComponent(member.token)}`)).status, 401);

  assert.equal((await call('POST', `/api/family/members/${member.id}/revoke`, alice.token)).status, 200);
  assert.equal((await call('GET', '/api/family/overview', member.token)).status, 401);
  const closed = await Promise.race([
    stream.text().then(() => true),
    new Promise((r) => setTimeout(() => r(false), 3000)),
  ]);
  assert.equal(closed, true, 'live stream stayed open after revoke');

  await call('POST', `/api/family/members/${caregiver.id}/respond`, caregiver.token, { decision: 'decline' });
  assert.equal((await call('GET', '/api/family/overview', caregiver.token)).status, 403);
});

test('in production, codes are neither returned nor logged', async () => {
  const owner = await call(
    'POST',
    '/api/auth/register',
    undefined,
    { name: 'Owner', email: 'owner@example.test', password: 'test-password' },
    prod.base,
  );
  const invite = await call(
    'POST',
    '/api/family/members/invite',
    owner.json.token,
    { name: 'Member', relationship: 'Parent', phone: '9000000004' },
    prod.base,
  );
  assert.equal(invite.status, 201);
  assert.ok(!/\b\d{6}\b/.test(invite.text));
  assert.equal((await call('POST', '/api/family/otp/send', undefined, { phone: '9000000004' }, prod.base)).status, 503);
  assert.ok(!/OTP:? \d{6}/.test(prod.log));
});

test('an old health data file cannot be downloaded from the dev server', async () => {
  const file = path.join(dev.dir, 'data/clinexa-store.json');
  assert.ok(fs.existsSync(file));
  for (const url of [
    '/data/clinexa-store.json',
    '/data/clinexa-store.json?raw',
    '/data/clinexa-store.json?import&raw',
    '/data/clinexa-store.json?url',
    '/DATA/clinexa-store.json',
    '//data/clinexa-store.json',
    `/@fs${file}`,
    `/@fs${file}?raw??`,
  ]) {
    const res = await call('GET', url);
    assert.ok(!res.text.includes(OLD_STORE_MARKER), `${url} exposed the store`);
  }
});
