import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { completeAnswer } from '../server/ai.ts';
import { hospitalsToCSV } from '../server/csv.ts';
import type { HospitalRecord } from '../server/types.ts';
import { startApp, type TestApp } from './helpers.ts';

// Defects found by the Phase 9 audit, so that they cannot come back
describe('audit findings', () => {
  let app: TestApp;
  before(async () => {
    app = await startApp({ aiUrl: 'http://127.0.0.1:9' });
  });
  after(() => app?.stop());

  it('a doctor does not learn which other doctors a patient sees', async () => {
    const patient = await app.registerPatient();
    const patientId = (await app.request('GET', '/api/patient/dashboard', { token: patient.token })).body.profile.id;
    const admin = (await app.request('POST', '/api/admin/login', { body: { passcode: 'test-admin-passcode' } })).body.token;
    const tokens: string[] = [];
    for (const name of ['Doctor First', 'Doctor Second']) {
      const email = `${name.split(' ')[1].toLowerCase()}@example.com`;
      const { body } = await app.request('POST', '/api/auth/register', {
        body: { name, email, password: 'Test-Passw0rd-123', role: 'doctor', registrationNumber: 'R-1' },
      });
      await app.request('PATCH', `/api/admin/doctors/${body.user.id}`, { token: admin, body: { status: 'approved' } });
      await app.request('POST', '/api/patient/doctors', { token: patient.token, body: { email } });
      tokens.push(body.token);
    }
    await app.request('PUT', '/api/patient/profile', { token: patient.token, body: { doctorAccessConsent: true } });
    await app.request('GET', `/api/doctor/patients/${patientId}`, { token: tokens[0] });
    const { body } = await app.request('GET', `/api/doctor/patients/${patientId}`, { token: tokens[1] });
    assert.deepEqual([...new Set(body.auditLogs.map((l: any) => l.actorName))], ['Doctor Second']);
  });

  it('one person keeps at most ten live streams, and opening several together drops none', async () => {
    const owner = await app.registerPatient();
    const open = async () => {
      const { body } = await app.request('POST', '/api/family/stream-ticket', { token: owner.token, body: {} });
      return new Promise<{ ended: boolean; close: () => void }>((resolve, reject) => {
        const req = http.get(`${app.url}/api/family/stream?ticket=${body.ticket}`, (res) => {
          assert.equal(res.statusCode, 200);
          const stream = { ended: false, close: () => req.destroy() };
          res.resume();
          res.on('close', () => (stream.ended = true));
          resolve(stream);
        });
        req.on('error', reject);
      });
    };
    const streams = await Promise.all(Array.from({ length: 10 }, open));
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(streams.filter((s) => s.ended).length, 0);
    streams.push(await open(), await open(), await open());
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(streams.filter((s) => !s.ended).length, 10);
    assert.deepEqual(streams.slice(-3).map((s) => s.ended), [false, false, false]);
    streams.forEach((s) => s.close());
  });

  it('says that a file is too large instead of asking for one', async () => {
    const { token } = await app.registerPatient();
    for (const [route, field] of [['report-analyze', 'fileBase64'], ['prescription-scan', 'imageBase64'], ['food-analyze', 'imageBase64']]) {
      const { status, body } = await app.request('POST', `/api/ai/${route}`, { token, body: { [field]: 'A'.repeat(10_000_001) } });
      assert.equal(status, 413, route);
      assert.match(body.error, /too large/);
    }
  });

  it('stops admin guesses that come from many addresses', async () => {
    const guess = async (i: number) => {
      const res = await fetch(`${app.url}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.0.${i}` },
        body: JSON.stringify({ passcode: `wrong-${i}` }),
      });
      return res.status;
    };
    const answers: number[] = [];
    for (let i = 0; i < 105; i += 1) answers.push(await guess(i));
    assert.deepEqual([answers[0], answers.at(-1)], [401, 429]);
  });

  it('an AI answer with extra fields or a number written as text can still be saved', () => {
    const schema = {
      type: 'object',
      properties: { name: { type: 'string' }, value: { type: ['number', 'null'] }, list: { type: 'array', items: { type: 'object', properties: { a: { type: 'string' } } } } },
      required: ['name', 'value', 'list'],
    };
    assert.deepEqual(completeAnswer({ name: 'x', value: '12.5', extra: 1, list: [{ a: 'b', c: 'd' }] }, schema as never), { name: 'x', value: 12.5, list: [{ a: 'b' }] });
    assert.deepEqual(completeAnswer({ name: {}, value: '12.5 g/dL' }, schema as never), { name: '', value: null, list: [] });
  });

  it('exports no spreadsheet formula, and leaves phone numbers alone', () => {
    const row = (phone: string, name = 'H') =>
      hospitalsToCSV([
        { name, type: 'Private', district: 'D', address: 'A', phone, opdTimings: '', emergencyAvailable: true, specialties: [], departments: [], doctors: [], verificationStatus: 'pending' } as unknown as HospitalRecord,
      ]).split('\r\n')[1];
    for (const evil of ["+1+cmd|' /C calc'!A0", '-1+HYPERLINK(1)', '=1+1', '@SUM(1)']) assert.ok(row('1', evil).startsWith("'"), evil);
    assert.match(row('+91 (79) 2268-3721'), /,\+91 \(79\) 2268-3721,/);
  });
});
