import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { PDF, PNG, startFakeCloudinary } from './fakeCloudinary.ts';
import { rawDatabase, startApp, startFakeAi, type FakeAi, type TestApp } from './helpers.ts';

const REPORT = {
  reportDate: '2026-12-01',
  reportType: 'CBC',
  title: 'Blood count',
  labName: 'Lab',
  extractedFacts: [],
  aiExplanation: 'All fine',
  comparisonNote: '',
  doctorQuestions: [],
};

describe('private files', () => {
  let app: TestApp;
  let ai: FakeAi;
  let cloud: Awaited<ReturnType<typeof startFakeCloudinary>>;
  let asha: string;
  let bela: string;

  const send = async (kind: string, data: Buffer, token = asha, name = 'રિપોર્ટ.pdf') => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(data)], { type: 'application/pdf' }), name);
    const res = await fetch(`${app.url}/api/uploads/${kind}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const eventually = async (check: () => boolean) => {
    for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 30));
    assert.ok(check());
  };

  before(async () => {
    [cloud, ai] = await Promise.all([startFakeCloudinary(), startFakeAi()]);
    app = await startApp({ aiUrl: ai.url, env: cloud.env });
    asha = (await app.registerPatient()).token;
    bela = (await app.registerPatient()).token;
  });
  after(async () => {
    await app?.stop();
    await cloud?.close();
    await ai?.close();
  });
  beforeEach(() => {
    cloud.failing = false;
  });

  it('stores a file as private, under a name that says nothing about the patient', async () => {
    const res = await send('report', PDF);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.upload.fileName, 'રિપોર્ટ.pdf');
    assert.equal(res.body.upload.publicId, undefined);
    const { url, body } = cloud.uploads.at(-1)!;
    assert.match(url, /\/raw\/upload$/);
    await send('report', PNG);
    assert.match(cloud.uploads.at(-1)!.url, /\/raw\/upload$/); // Scans too, so that no byte changes
    assert.match(body, /name="type"\r\n\r\nauthenticated/);
    assert.match(body, /name="public_id"\r\n\r\nsvayu\/report\/[0-9a-f-]{36}\.pdf\r/);
  });

  it('gives only the owner a signed link that expires in five minutes', async () => {
    const { id } = (await send('report', PNG)).body.upload;
    const mine = await app.request('GET', `/api/uploads/${id}/access`, { token: asha });
    assert.equal(mine.status, 200);
    const link = new URL(mine.body.url);
    const seconds = Number(link.searchParams.get('expires_at')) - Date.now() / 1000;
    assert.ok(seconds > 200 && seconds <= 301, String(seconds));
    assert.equal(link.searchParams.get('type'), 'authenticated');
    assert.ok(link.searchParams.get('signature'));
    assert.ok(!JSON.stringify(mine.body).includes('testsecret'));

    assert.equal((await app.request('GET', `/api/uploads/${id}/access`)).status, 401);
    assert.equal((await app.request('GET', `/api/uploads/${id}/access`, { token: bela })).status, 404);
    assert.equal((await app.request('DELETE', `/api/uploads/${id}`, { token: bela })).status, 404);
    assert.equal((await app.request('GET', '/api/uploads', { token: bela })).body.uploads.length, 0);
  });

  it('checks what a file really is, and its size', async () => {
    assert.equal((await send('report', Buffer.from('<script>alert(1)</script> not a pdf'))).status, 415);
    assert.equal((await send('profile', PDF)).status, 415);
    assert.equal((await send('report', Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]))).status, 413);
    assert.equal((await send('report', PDF, 'not-a-token')).status, 401);
  });

  it('uses what the file is, whatever the browser says it is', async () => {
    const { body } = await send('report', PNG, asha, 'scan.pdf'); // Sent as application/pdf
    assert.equal(body.upload.mimeType, 'image/png');
    const calls = ai.requests.length;
    const res = await app.request('POST', '/api/ai/prescription-scan', {
      token: asha,
      body: { imageBase64: Buffer.from('MZ this is a program, not a photo').toString('base64'), mimeType: 'image/png' },
    });
    assert.equal(res.status, 415);
    assert.equal(ai.requests.length, calls); // Refused before anything was sent to the AI
  });

  it('stores other attachments for their owner only', async () => {
    const { status, body } = await send('attachment', PDF);
    assert.equal(status, 201);
    assert.equal(body.upload.kind, 'attachment');
    assert.equal((await app.request('GET', `/api/uploads/${body.upload.id}/access`, { token: asha })).status, 200);
    assert.equal((await app.request('GET', `/api/uploads/${body.upload.id}/access`, { token: bela })).status, 404);
    assert.equal((await send('anything-else', PDF)).status, 404);
  });

  it('keeps one profile photo, and forgets it when it is deleted', async () => {
    const photo = async () =>
      (await app.request('GET', '/api/patient/dashboard', { token: asha })).body.profile.photoUploadId;
    const first = (await send('profile', PNG)).body.upload.id;
    assert.equal(await photo(), first);
    const second = (await send('profile', PNG)).body.upload.id;
    assert.equal(await photo(), second);
    assert.equal((await app.request('GET', `/api/uploads/${first}/access`, { token: asha })).status, 404);
    // A caller cannot point their profile at somebody else's file
    await app.request('PUT', '/api/patient/profile', { token: bela, body: { photoUploadId: second } });
    const other = (await app.request('GET', '/api/patient/dashboard', { token: bela })).body.profile;
    assert.equal(other.photoUploadId, undefined);
    assert.equal((await app.request('DELETE', `/api/uploads/${second}`, { token: asha })).status, 200);
    assert.equal(await photo(), undefined);
  });

  it('keeps the original with an analysed report, and deletes it with the report', async () => {
    ai.answer = REPORT;
    const body = {
      fileName: 'cbc.png',
      mimeType: 'image/png',
      fileBase64: `data:image/png;base64,${PNG.toString('base64')}`,
    };
    const { status, body: created } = await app.request('POST', '/api/ai/report-analyze', { token: asha, body });
    assert.equal(status, 201, JSON.stringify(created));
    assert.ok(created.report.uploadId);
    assert.equal(
      (await app.request('GET', `/api/uploads/${created.report.uploadId}/access`, { token: asha })).status,
      200,
    );

    const before = cloud.deleted.length;
    assert.equal((await app.request('DELETE', `/api/reports/${created.report.id}`, { token: asha })).status, 200);
    await eventually(() => cloud.deleted.length === before + 1);
    assert.equal(
      (await app.request('GET', `/api/uploads/${created.report.uploadId}/access`, { token: asha })).status,
      404,
    );
  });

  it('still saves the analysis when the file cannot be stored', async () => {
    ai.answer = REPORT;
    cloud.failing = true;
    const body = { mimeType: 'image/png', fileBase64: PNG.toString('base64') };
    const res = await app.request('POST', '/api/ai/report-analyze', { token: asha, body });
    assert.equal(res.status, 201);
    assert.equal(res.body.report.uploadId, undefined);
    assert.equal((await send('report', PDF)).status, 502);
  });

  it('saves a scanned prescription for the patient to check', async () => {
    const medicine = {
      name: 'Metformin',
      strength: '500 mg',
      prescribedDose: '1',
      frequency: '',
      foodTiming: 'after_food',
      instructions: '',
    };
    ai.answer = { doctorName: 'Dr Test', medicines: [medicine] };
    const scan = await app.request('POST', '/api/ai/prescription-scan', {
      token: asha,
      body: { imageBase64: PNG.toString('base64') },
    });
    assert.equal(scan.status, 200, JSON.stringify(scan.body));
    assert.deepEqual(scan.body.medicines, [medicine]);
    const list = async (token: string) =>
      (await app.request('GET', '/api/prescriptions', { token })).body.prescriptions;
    assert.equal((await list(asha))[0].verificationStatus, 'unverified');
    assert.deepEqual(await list(bela), []);
    const url = `/api/prescriptions/${scan.body.prescriptionId}`;
    assert.equal((await app.request('PATCH', `${url}/confirm`, { token: bela })).status, 404);
    assert.equal(
      (await app.request('PATCH', `${url}/confirm`, { token: asha })).body.prescription.verificationStatus,
      'confirmed_by_patient',
    );
    assert.equal((await app.request('DELETE', url, { token: asha })).status, 200);
    assert.deepEqual(await list(asha), []);
  });

  it('lets a doctor open an original only while the patient shares it', async () => {
    ai.answer = REPORT;
    const { body: made } = await app.request('POST', '/api/ai/report-analyze', {
      token: bela,
      body: { fileBase64: PNG.toString('base64') },
    });
    const admin = (await app.request('POST', '/api/admin/login', { body: { passcode: 'test-admin-passcode' } })).body
      .token;
    const doctor = (
      await app.request('POST', '/api/auth/register', {
        body: {
          name: 'Doctor',
          email: 'doc@example.com',
          password: 'Test-Passw0rd',
          role: 'doctor',
          registrationNumber: 'T1',
        },
      })
    ).body;
    await app.request('PATCH', `/api/admin/doctors/${doctor.user.id}`, { token: admin, body: { status: 'approved' } });
    const url = `/api/doctor/patients/${made.report.patientId}/reports/${made.report.id}/file`;
    const open = async () => (await app.request('GET', url, { token: doctor.token })).status;
    assert.equal(await open(), 403);
    await app.request('POST', '/api/patient/doctors', { token: bela, body: { email: 'doc@example.com', switchOnConsents: true } });
    assert.equal(await open(), 200);
    await app.request('PUT', '/api/patient/profile', { token: bela, body: { shareReportsConsent: false } });
    assert.equal(await open(), 403);
  });

  it('erasing an account deletes its files, even if Cloudinary is down at first', async () => {
    const carol = await app.registerPatient();
    await send('report', PDF, carol.token);
    cloud.failing = true;
    assert.equal((await app.request('DELETE', '/api/patient/data', { token: carol.token, body: { password: carol.password, confirm: 'DELETE' } })).status, 200);
    await new Promise((r) => setTimeout(r, 1500));
    const raw = await rawDatabase(app.mongoUrl);
    assert.equal(raw.file_deletions.length, 1); // Still waiting, and tried again later
    cloud.failing = false;
    const before = cloud.deleted.length;
    const other = (await send('report', PDF)).body.upload.id;
    await app.request('DELETE', `/api/uploads/${other}`, { token: asha });
    await eventually(() => cloud.deleted.length >= before + 2);
  });
});
