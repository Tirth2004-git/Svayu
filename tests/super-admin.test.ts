/** The one Super Admin, automatic roles after one sign-in form, and the migration of saved roles. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { mongo } from 'mongoose';
import { ADMIN, dropDatabase, newDatabaseUrl, rawDatabase, signInAdmin, startApp, type TestApp, TEST_KEY } from './helpers.ts';

const PASSWORD = 'Test-Passw0rd-123';
const OVERVIEW = '/api/admin/overview';
const DASHBOARD = '/api/patient/dashboard';
const OFF = { SVAYU_BOOTSTRAP_ADMIN_ENABLED: 'false', SVAYU_BOOTSTRAP_ADMIN_PASSWORD: '' };

const login = (app: TestApp, email: string, password: string) => app.request('POST', '/api/auth/login', { body: { email, password } });
const statusOf = async (app: TestApp, url: string, token?: string) => (await app.request('GET', url, { token })).status;
const withDatabase = async <T>(url: string, work: (db: mongo.Db) => Promise<T>) => {
  const client = await mongo.MongoClient.connect(url);
  try {
    return await work(client.db());
  } finally {
    await client.close();
  }
};
const users = (db: mongo.Db) => db.collection<any>('users');

describe('one sign-in form for every account', () => {
  let app: TestApp;
  before(async () => {
    app = await startApp();
  });
  after(() => app?.stop());

  it('signs in the administrator, and the saved role opens the admin area only', async () => {
    const { status, body } = await login(app, ' SvayuAdmin2026@Gmail.com ', ADMIN.password);
    assert.equal(status, 200);
    assert.deepEqual([body.user.role, body.user.email], ['super_admin', ADMIN.email]);
    for (const url of [OVERVIEW, '/api/admin/doctors', '/api/admin/ai-usage', '/api/admin/hospitals/export-csv']) {
      assert.equal(await statusOf(app, url, body.token), 200, url);
    }
    assert.equal(await statusOf(app, DASHBOARD, body.token), 403);
    const { body: me } = await app.request('GET', '/api/auth/me', { token: body.token });
    assert.deepEqual([me.user.role, me.permissions.area], ['super_admin', 'admin']);
    const { users: saved } = await rawDatabase(app.mongoUrl);
    assert.equal(saved.filter((u) => u.role === 'super_admin').length, 1);
    assert.ok(!JSON.stringify(await rawDatabase(app.mongoUrl)).includes(ADMIN.password));
    assert.ok(!app.output().includes(ADMIN.password));
  });

  it('signs in everyone else as a normal user, who gets 403 from every admin route', async () => {
    const { email, password } = await app.registerPatient();
    const { body } = await login(app, email, password);
    assert.equal(body.user.role, 'user');
    assert.equal(await statusOf(app, DASHBOARD, body.token), 200);
    for (const [method, url] of [
      ['GET', OVERVIEW], ['GET', '/api/admin/ai-usage'], ['GET', '/api/ADMIN/overview/'], ['GET', '/api/admin/doctors'], ['PATCH', '/api/admin/doctors/x'],
      ['POST', '/api/admin/hospitals'], ['PUT', '/api/admin/hospitals/x'], ['DELETE', '/api/admin/hospitals/x'],
      ['DELETE', '/api/admin/hospitals/delete-all'], ['POST', '/api/admin/hospitals/bulk-csv'], ['GET', '/api/admin/hospitals/export-csv'],
    ]) {
      const res = await app.request(method, url, { token: body.token, body: method === 'GET' ? undefined : { role: 'super_admin' } });
      assert.equal(res.status, 403, `${method} ${url}`);
    }
  });

  it('refuses wrong passwords with the same answer for every address', async () => {
    const wrong = await login(app, ADMIN.email, 'wrong');
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong, await login(app, 'nobody@example.com', 'wrong'));
  });

  it('says what is wrong with the fields', async () => {
    const answer = async (body: object) => (await app.request('POST', '/api/auth/login', { body })).body.error;
    assert.equal(await answer({}), 'Email and password are required.');
    assert.match(await answer({ email: '', password: 'x' }), /enter your email/);
    assert.match(await answer({ email: 'a@example.com', password: '' }), /enter your password/);
    assert.match(await answer({ email: 'a@example.com' }), /enter your password/);
    assert.match(await answer({ email: 'svayu@gmail', password: 'x' }), /complete email address/);
  });

  it('nobody can register as an administrator, take the address, or change a role', async () => {
    const register = (body: object) => app.request('POST', '/api/auth/register', { body: { name: 'Mallory', password: PASSWORD, ...body } });
    for (const role of ['admin', 'super_admin', 'SUPER_ADMIN', ['super_admin']]) {
      assert.equal((await register({ email: 'm@example.com', role })).status, 400);
    }
    assert.equal((await register({ email: 'SvayuAdmin2026@gmail.com' })).status, 409);
    const sneaky = await register({ email: 'm@example.com', accountStatus: 'active', isAdmin: true });
    assert.deepEqual([sneaky.status, sneaky.body.user.role], [201, 'user']);
    const { token } = sneaky.body;
    await app.request('PUT', '/api/patient/profile', { token, body: { role: 'super_admin' } });
    const again = await app.request('POST', '/api/auth/login', { body: { email: 'm@example.com', password: PASSWORD, role: 'super_admin' } });
    assert.equal(again.body.user.role, 'user');
    assert.equal(await statusOf(app, OVERVIEW, again.body.token), 403);
  });

  it('MongoDB refuses a second Super Admin', async () => {
    await app.registerPatient();
    await assert.rejects(withDatabase(app.mongoUrl, (db) => users(db).updateOne({ role: 'user' }, { $set: { role: 'super_admin' } })), /duplicate key/);
  });

  it('losing the role counts at once, also for an open session', async () => {
    const token = await signInAdmin(app);
    const set = (role: string) => withDatabase(app.mongoUrl, (db) => users(db).updateOne({ _id: (claims(token)).userId }, { $set: { role } }));
    await set('user');
    assert.equal(await statusOf(app, OVERVIEW, token), 401);
    assert.equal(await statusOf(app, OVERVIEW, (await login(app, ADMIN.email, ADMIN.password)).body.token), 403);
    await set('super_admin');
    assert.equal(await statusOf(app, OVERVIEW, token), 200);
  });
});
const claims = (token: string) => JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());

describe('setting up the Super Admin', { concurrency: true }, () => {
  const run = async (mongoUrl: string, env: Record<string, string>, work: (app: TestApp) => Promise<unknown>) => {
    const app = await startApp({ mongoUrl, env });
    try {
      await work(app);
    } finally {
      await app.stop({ keepDatabase: true });
    }
  };
  const admins = async (url: string) => (await rawDatabase(url)).users.filter((u) => u.role === 'super_admin');

  it('happens only when switched on, with the official address and a good password', async () => {
    await Promise.all(
      ([
        [OFF, /super_admin_missing/],
        [{ SVAYU_BOOTSTRAP_ADMIN_EMAIL: 'someone@example.com' }, /must be svayuadmin2026@gmail\.com/],
        [{ SVAYU_BOOTSTRAP_ADMIN_PASSWORD: '' }, /PASSWORD is not set/],
        [{ SVAYU_BOOTSTRAP_ADMIN_PASSWORD: 'short' }, /at least 10/],
      ] as Array<[Record<string, string>, RegExp]>).map(async ([env, said]) => {
        const url = newDatabaseUrl();
        try {
          await run(url, env, async (app) => {
            assert.match(app.output(), said);
            assert.equal((await login(app, ADMIN.email, ADMIN.password)).status, 401);
          });
          assert.equal((await admins(url)).length, 0);
        } finally {
          await dropDatabase(url);
        }
      }),
    );
  });

  it('promotes an existing account only with its own password, and keeps that password and its records', async () => {
    const url = newDatabaseUrl();
    const own = 'The-owners-own-pass-5';
    try {
      // Before the address was reserved, somebody could have registered with it: made here by changing another account
      let old = '';
      await run(url, OFF, async (app) => {
        await app.request('POST', '/api/auth/register', { body: { name: 'Owner', email: 'owner@example.com', password: own } });
        old = (await login(app, 'owner@example.com', own)).body.token;
        await app.request('POST', '/api/vitals', { token: old, body: { type: 'heart_rate', value: 70, unit: 'bpm' } });
      });
      await rename(url, 'owner@example.com', ADMIN.email);
      const before = (await rawDatabase(url)).users[0];
      await run(url, {}, async (app) => {
        assert.match(app.output(), /has another password/);
        assert.ok(!app.output().includes(ADMIN.password));
        assert.equal((await login(app, ADMIN.email, own)).body.user.role, 'user');
        assert.equal((await login(app, ADMIN.email, ADMIN.password)).status, 401);
      });
      assert.equal((await rawDatabase(url)).users[0].sealed, before.sealed);
      await run(url, { SVAYU_BOOTSTRAP_ADMIN_PASSWORD: own }, async (app) => {
        assert.match(app.output(), /"promoted"/);
        assert.equal(await statusOf(app, DASHBOARD, old), 401); // Earlier sessions end
        const { body } = await login(app, ADMIN.email, own);
        assert.equal(body.user.role, 'super_admin');
        assert.equal(await statusOf(app, OVERVIEW, body.token), 200);
      });
      assert.equal((await admins(url)).length, 1);
      assert.equal((await rawDatabase(url)).vitals.length, 1);
    } finally {
      await dropDatabase(url);
    }
  });

  it('works once: a restart neither resets the password nor brings a deleted admin back', async () => {
    const url = newDatabaseUrl();
    try {
      await run(url, {}, async (app) => void (await signInAdmin(app)));
      const [first] = await admins(url);
      await run(url, { SVAYU_BOOTSTRAP_ADMIN_PASSWORD: 'Another-password-77' }, async (app) => {
        assert.match(app.output(), /already_done/);
        assert.equal((await login(app, ADMIN.email, 'Another-password-77')).status, 401);
        await signInAdmin(app);
      });
      assert.equal((await admins(url))[0].sealed, first.sealed);
      await withDatabase(url, (db) => users(db).deleteMany({ role: 'super_admin' }));
      await run(url, {}, async (app) => void assert.equal((await login(app, ADMIN.email, ADMIN.password)).status, 401));
    } finally {
      await dropDatabase(url);
    }
  });

  it('two servers that start together make one admin', async () => {
    const url = newDatabaseUrl();
    try {
      await Promise.all([run(url, {}, signInAdmin), run(url, {}, signInAdmin)]);
      assert.equal((await admins(url)).length, 1);
    } finally {
      await dropDatabase(url);
    }
  });
});

/** Gives a saved account another address, with the app's own encryption. */
async function rename(url: string, from: string, to: string) {
  process.env.HEALTH_DATA_ENCRYPTION_KEY = TEST_KEY;
  const { decodeRecord, emailLookup, encodeRecord } = await import('../server/repositories/records.ts');
  await withDatabase(url, async (db) => {
    const doc = await users(db).findOne({ emailLookup: emailLookup(from) });
    const { set } = encodeRecord('users', { ...decodeRecord('users', doc), email: to });
    await users(db).updateOne({ _id: doc._id }, { $set: set });
  });
}

describe('migrating the roles', () => {
  const url = newDatabaseUrl();
  let dir: string;
  let ids: Record<string, string>;
  const migrate = (...args: string[]) =>
    new Promise<{ code: number | null; output: string }>((resolve) => {
      const script = path.resolve(import.meta.dirname, '../scripts/migrate-roles.ts');
      const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), script, ...args], {
        cwd: dir,
        env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, MONGO_URL: url, HEALTH_DATA_ENCRYPTION_KEY: TEST_KEY },
      });
      let output = '';
      child.stdout.on('data', (d) => (output += d));
      child.stderr.on('data', (d) => (output += d));
      child.once('close', (code) => resolve({ code, output }));
    });
  const roles = async () => Object.fromEntries((await rawDatabase(url)).users.map((u) => [u._id, u.role]));
  const files = (start: string) => fs.readdirSync(path.join(dir, 'data/backups')).filter((f) => f.startsWith(start)).sort();
  /** Everything except the roles and what sign-ins and the server add by themselves. */
  const content = async () => {
    const { users: accounts, audit_logs, sessions, settings, ...rest } = await rawDatabase(url);
    return JSON.stringify([accounts.map(({ role, rev, ...u }) => u), rest]);
  };

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svayu-roles-'));
    const app = await startApp({ mongoUrl: url, env: OFF });
    const register = async (name: string, more = {}) =>
      (await app.request('POST', '/api/auth/register', { body: { name, email: `${name}@example.com`, password: PASSWORD, ...more } })).body;
    const patient = await register('patient');
    const [stray, other, doctor] = [await register('stray'), await register('other'), await register('doctor', { role: 'doctor', registrationNumber: 'R1' })];
    ids = { patient: patient.user.id, stray: stray.user.id, other: other.user.id, doctor: doctor.user.id };
    await app.request('POST', '/api/vitals', { token: patient.token, body: { type: 'heart_rate', value: 70, unit: 'bpm' } });
    await app.stop({ keepDatabase: true });
    // As earlier versions saved them
    await withDatabase(url, async (db) => {
      for (const [who, role] of [['patient', 'patient'], ['stray', 'admin'], ['other', 'super_admin']]) {
        await users(db).updateOne({ _id: ids[who] }, { $set: { role } });
      }
    });
  });
  after(async () => {
    await dropDatabase(url);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('accounts that are not migrated yet work as normal users', async () => {
    const app = await startApp({ mongoUrl: url, env: OFF });
    try {
      for (const who of ['patient', 'stray']) {
        const { status, body } = await login(app, `${who}@example.com`, PASSWORD);
        assert.deepEqual([status, body.user.role], [200, 'user']);
        assert.equal(await statusOf(app, DASHBOARD, body.token), 200);
        assert.equal(await statusOf(app, OVERVIEW, body.token), 403);
      }
      assert.equal((await login(app, 'doctor@example.com', PASSWORD)).body.user.role, 'doctor');
    } finally {
      await app.stop({ keepDatabase: true });
    }
  });

  it('a dry run writes nothing', async () => {
    const before = JSON.stringify(await rawDatabase(url));
    const { code, output } = await migrate();
    assert.equal(code, 0, output);
    assert.match(output, /DRY RUN: nothing was written/);
    assert.equal(JSON.stringify(await rawDatabase(url)), before);
    assert.ok(!fs.existsSync(path.join(dir, 'data')));
  });

  it('changes only the roles, reports, can be repeated and can be undone', async () => {
    const [before, rolesBefore] = [await content(), await roles()];
    const { code, output } = await migrate('--apply');
    assert.equal(code, 0, output);
    const expected = { [ids.patient]: 'user', [ids.stray]: 'user', [ids.other]: 'user', [ids.doctor]: 'doctor' };
    assert.deepEqual(await roles(), expected);
    assert.equal(await content(), before);

    const [name] = files('role-migration-report');
    const text = fs.readFileSync(path.join(dir, 'data/backups', name), 'utf8');
    const report = JSON.parse(text);
    assert.equal(report.officialAdministrator.email, ADMIN.email);
    assert.equal(report.assignedUserRole.changed.length, 3);
    assert.deepEqual(report.keptDoctorRole, [ids.doctor]);
    assert.deepEqual(report.needManualVerification.map((c: any) => c.id).sort(), [ids.stray, ids.other].sort());
    assert.deepEqual(report.recordsPreserved.vitals, { before: 1, after: 1 });
    assert.doesNotMatch(text, /example\.com/);

    assert.match((await migrate('--apply')).output, /3 already, 0 changed/);
    const [backup] = files('users-before-roles');
    assert.equal(files('users-before-roles').length, 1);
    assert.doesNotMatch(fs.readFileSync(path.join(dir, 'data/backups', backup), 'utf8'), /example\.com/);
    assert.match((await migrate('--rollback', path.join(dir, 'data/backups', backup))).output, /Roles put back: 2/);
    assert.deepEqual(await roles(), { ...rolesBefore, [ids.other]: 'user' }); // Nobody becomes admin from a file
    await migrate('--apply');
    assert.equal(await content(), before);

    // Everyone still signs in with the password they had, next to the one admin
    const app = await startApp({ mongoUrl: url });
    try {
      for (const who of ['patient', 'stray', 'other', 'doctor']) assert.equal((await login(app, `${who}@example.com`, PASSWORD)).status, 200);
      await signInAdmin(app);
    } finally {
      await app.stop({ keepDatabase: true });
    }
    assert.equal((await rawDatabase(url)).users.filter((u) => u.role === 'super_admin').length, 1);
  });
});
