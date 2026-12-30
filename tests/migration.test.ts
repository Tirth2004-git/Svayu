import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { mongo } from 'mongoose';
import {
  dropDatabase,
  newDatabaseUrl,
  rawDatabase,
  startApp,
  TEST_KEY,
  TEST_SESSION_SECRET,
  type TestApp,
} from './helpers.ts';

const SCRIPT = path.resolve(import.meta.dirname, '../scripts/migrate-json-to-mongodb.ts');
const NOW = '2026-12-01T08:00:00.000Z';
const PASSWORD = 'Old-Passw0rd';
const salt = 'ab'.repeat(16);

const user = (id: string, email: string) => ({
  id,
  email,
  name: `${id} name`,
  role: 'patient', // As the old app wrote it
  accountStatus: 'active',
  createdAt: NOW,
  passwordSalt: salt,
  passwordHash: crypto.scryptSync(PASSWORD, salt, 64).toString('hex'),
});
const vital = (id: string, patientId: string, value: unknown = 98) => ({
  id,
  patientId,
  type: 'spo2',
  value,
  unit: '%',
  source: 'self_reported',
  enteredBy: 'patient',
  measuredAt: NOW,
  createdAt: NOW,
});

describe('moving the JSON file into MongoDB', () => {
  const mongoUrl = newDatabaseUrl();
  let dir: string;
  let file: string;
  let app: TestApp | undefined;

  const store = {
    users: [user('pat-a', 'a@example.com'), user('pat-b', 'b@example.com'), user('pat-c', 'A@example.com')],
    patientProfiles: {
      'pat-a': { id: 'pat-a', fullName: 'Person A', doctorAccessConsent: true, shareReportsConsent: true },
    },
    doctorGrants: [
      { id: 'g1', patientId: 'pat-a', doctorUserId: 'pat-b', createdAt: NOW },
      { id: 'g2', patientId: 'pat-a', doctorUserId: 'pat-c', createdAt: NOW }, // pat-c cannot be copied
    ],
    vitals: [
      vital('v1', 'pat-a'),
      vital('v2', 'pat-b'),
      vital('v3', 'patient-primary'),
      vital('v1', 'pat-a'), // the same record twice
      vital('v2', 'pat-b', 91), // a different record with an id that is taken
      vital('v4', 'pat-a', 'not a number'),
      { ...vital('v5', 'pat-a'), oldField: 'kept in the file' },
      { patientId: 'pat-a' }, // no id
    ],
    somethingOld: [{ id: 1 }],
  };
  const run = (...args: string[]) =>
    new Promise<{ code: number | null; output: string }>((resolve) => {
      const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), SCRIPT, ...args], {
        cwd: dir,
        env: {
          PATH: process.env.PATH,
          MONGO_URL: mongoUrl,
          HEALTH_DATA_ENCRYPTION_KEY: TEST_KEY,
          SESSION_SECRET: TEST_SESSION_SECRET,
          ADMIN_PASSCODE: 'x-test-passcode',
        },
      });
      let output = '';
      child.stdout.on('data', (d) => (output += d));
      child.stderr.on('data', (d) => (output += d));
      child.once('close', (code) => resolve({ code, output }));
    });
  const backups = () => fs.readdirSync(path.join(dir, 'data/backups')).filter((f) => f.endsWith('.backup'));
  const report = () => {
    const folder = path.join(dir, 'data/backups');
    const last = fs
      .readdirSync(folder)
      .filter((f) => f.startsWith('migration-report'))
      .sort()
      .at(-1)!;
    return JSON.parse(fs.readFileSync(path.join(folder, last), 'utf8'));
  };
  const login = async (email: string) =>
    (await app!.request('POST', '/api/auth/login', { body: { email, password: PASSWORD } })).body.token as string;

  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svayu-migrate-'));
    fs.mkdirSync(path.join(dir, 'data'));
    file = path.join(dir, 'data/clinexa-store.json');
    fs.writeFileSync(file, JSON.stringify(store));
  });
  after(async () => {
    await app?.stop({ keepDatabase: true });
    await dropDatabase(mongoUrl);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('a dry run reports and writes nothing', async () => {
    const { output } = await run('--dry-run');
    assert.match(output, /DRY RUN: nothing was written/);
    assert.ok(!fs.existsSync(path.join(dir, 'data/backups')));
    const saved = await rawDatabase(mongoUrl);
    assert.equal(Object.values(saved).flat().length, 0);
  });

  it('moves and checks every good record, and names every other one', async () => {
    const { code, output } = await run();
    assert.equal(code, 1, output); // Some records need attention
    const { lists, problems, fieldsNotCopied, listsNotCopied } = report();
    const { inFile, moved, verified, duplicate, failed, withoutAccount } = lists.vitals;
    assert.deepEqual(
      { inFile, moved, verified, duplicate, failed, withoutAccount },
      { inFile: 8, moved: 4, verified: 4, duplicate: 1, failed: 3, withoutAccount: 1 },
    );
    assert.equal(moved + duplicate + failed, inFile);
    assert.deepEqual([lists.users.moved, lists.users.verified], [2, 2]);
    assert.ok(problems.some((p: any) => p.list === 'users' && p.id === 'pat-c'));
    assert.ok(problems.some((p: any) => p.id === 'v4' && /value/.test(p.reason)));
    assert.deepEqual(fieldsNotCopied, { 'vitals.oldField': 1 });
    assert.deepEqual(listsNotCopied, { somethingOld: 1 });
    assert.ok(!JSON.stringify(report()).includes('example.com') && !output.includes('example.com'));
    assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify(store)); // The file is untouched
  });

  it('does not call a migration successful while records or links are missing', async () => {
    const { verification: v, problems } = report();
    assert.equal(v.passed, false);
    assert.equal(v.sourceRecords, v.importedRecords + v.duplicateRecords + v.failedRecords);
    assert.equal(v.checks['no record failed'], false);
    assert.equal(v.checks['every link between records still works'], false);
    assert.equal(v.linksInFile - v.linksInMongo, 1);
    assert.ok(problems.some((p: any) => p.id === 'g2' && /doctorUserId/.test(p.reason)));
    assert.equal(v.checks['every copied record has the same content as in the file'], true);
    assert.equal(v.checks['the JSON file is unchanged'], true);
  });

  it('calls it successful once every check passes, and says so again on a second run', async () => {
    const good = path.join(dir, 'good.json');
    fs.writeFileSync(
      good,
      JSON.stringify({ ...store, users: store.users.slice(0, 2), doctorGrants: store.doctorGrants.slice(0, 1), vitals: store.vitals.slice(0, 3) }),
    );
    const before = Object.values(await rawDatabase(mongoUrl)).flat().length;
    const { code, output } = await run('--file', good);
    assert.equal(code, 0, output);
    assert.match(output, /MIGRATION SUCCESSFUL/);
    assert.equal(Object.values(await rawDatabase(mongoUrl)).flat().length, before); // Nothing twice
  });

  it('does not quote a damaged file in its error', async () => {
    const bad = path.join(dir, 'bad.json');
    fs.writeFileSync(bad, '{"users":[{"name":"Person A",,');
    const { code, output } = await run('--file', bad);
    assert.equal(code, 1);
    assert.match(output, /not valid JSON/);
    assert.ok(!output.includes('Person A'));
  });

  it('keeps an encrypted backup that opens to exactly the same file', async () => {
    const backup = path.join('data/backups', backups()[0]);
    assert.ok(!fs.readFileSync(path.join(dir, backup), 'utf8').includes('Person A'));
    assert.equal((await run('--restore-backup', backup, '--to', 'restored.json')).code, 0);
    assert.equal(fs.readFileSync(path.join(dir, 'restored.json'), 'utf8'), JSON.stringify(store));
    assert.equal((await run('--restore-backup', backup, '--to', 'restored.json')).code, 1); // Never overwrites
  });

  it('lets people sign in with their old password and see only their own records', async () => {
    app = await startApp({ mongoUrl });
    const { body } = await app.request('GET', '/api/patient/dashboard', { token: await login('a@example.com') });
    assert.equal(body.profile.fullName, 'Person A');
    assert.deepEqual(body.vitals.map((v: any) => v.id).sort(), ['v1', 'v5']);
  });

  it('run again, it keeps newer changes and does not bring deleted records back', async () => {
    const token = await login('a@example.com');
    await app!.request('PUT', '/api/patient/profile', { token, body: { fullName: 'Changed in the app' } });
    assert.equal((await app!.request('DELETE', '/api/vitals/v5', { token })).status, 200);
    await run();
    const { lists } = report();
    assert.equal(lists.patientProfiles.keptMongoVersion, 1);
    const { moved, alreadyThere, deletedInApp } = lists.vitals;
    assert.deepEqual({ moved, alreadyThere, deletedInApp }, { moved: 0, alreadyThere: 3, deletedInApp: 1 });
    const { body } = await app!.request('GET', '/api/patient/dashboard', { token });
    assert.equal(body.profile.fullName, 'Changed in the app');
    assert.deepEqual(
      body.vitals.map((v: any) => v.id),
      ['v1'],
    );
  });

  it('gives records saved without an account to the person chosen, and to nobody otherwise', async () => {
    const token = await login('b@example.com');
    const ids = async () =>
      (await app!.request('GET', '/api/patient/dashboard', { token })).body.vitals.map((v: any) => v.id).sort();
    assert.deepEqual(await ids(), ['v2']);
    assert.match((await run('--assign-unclaimed-to=nobody@example.com')).output, /No patient account uses/);
    await run('--assign-unclaimed-to=b@example.com');
    assert.deepEqual(await ids(), ['v2', 'v3']);
  });

  it('stops before writing when the key is not the one the database uses', async () => {
    const client = await mongo.MongoClient.connect(mongoUrl);
    const count = () => client.db().collection('vitals').countDocuments();
    const before = await count();
    const good = process.env.PATH;
    const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), SCRIPT], {
      cwd: dir,
      env: {
        PATH: good,
        MONGO_URL: mongoUrl,
        HEALTH_DATA_ENCRYPTION_KEY: 'another-key-altogether',
        SESSION_SECRET: TEST_SESSION_SECRET,
      },
    });
    assert.equal(await new Promise((resolve) => child.once('close', resolve)), 1);
    assert.equal(await count(), before);
    await client.close();
  });
});
