import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ageOn, defaultProfile, refreshProfile } from '../server/services/patientDefaults.ts';
import { consentsOf } from '../server/services/consents.ts';
import { knownPerson } from '../server/services/assessment.ts';
import { codeAt, matchingStep, stepNow } from '../server/services/twoFactor.ts';
import { PNG, startFakeCloudinary } from './fakeCloudinary.ts';
import { rawDatabase, startApp, type TestApp } from './helpers.ts';

type Person = Awaited<ReturnType<TestApp['registerPatient']>>;
const ALL = { summaries: true, reports: true, vitals: true, medicines: true };

describe('profile rules', () => {
  it('works out the age, and changes it on the birthday', () => {
    assert.equal(ageOn('2000-06-15', '2026-06-14'), 25);
    assert.equal(ageOn('2000-06-15', '2026-06-15'), 26);
    assert.equal(ageOn('2004-02-29', '2026-02-28'), 21);
    assert.equal(ageOn('2004-02-29', '2026-03-01'), 22);
  });

  it('assumes nothing about a new patient', () => {
    const profile = defaultProfile('p');
    assert.deepEqual(new Set(Object.values(consentsOf(profile))), new Set([false]));
    assert.equal(profile.emergencyContactPhone, '');
    assert.deepEqual(knownPerson(profile), { age: undefined, sex: undefined });
    assert.deepEqual(knownPerson({ ...profile, dateOfBirth: '1990-01-01', age: 36, sex: 'prefer_not_to_say' }), { age: 36, sex: undefined });
    // What an earlier version filled in for everybody
    assert.equal(knownPerson({ ...profile, age: 34, sex: 'male' }).sex, undefined);
  });

  it('drops the ambulance number an earlier version saved as a personal contact, and nothing else', () => {
    const old = { ...defaultProfile('p'), phone: '9876543210', emergencyContactName: 'Meena' };
    assert.equal(refreshProfile({ ...old, emergencyContactPhone: '108' }).emergencyContactPhone, '');
    const kept = refreshProfile({ ...old, emergencyContactPhone: '9876501234' });
    assert.deepEqual([kept.emergencyContactPhone, kept.emergencyContactName, kept.phone], ['9876501234', 'Meena', '9876543210']);
  });

  it('keeps the choices of a profile from before there were five switches', () => {
    const { shareSummariesConsent, shareVitalsConsent, shareMedicinesConsent, ...old } = defaultProfile('p');
    const now = consentsOf({ ...old, doctorAccessConsent: true, shareReportsConsent: false });
    assert.deepEqual(now, {
      doctorAccessConsent: true, shareReportsConsent: false, shareSummariesConsent: false, shareVitalsConsent: true, shareMedicinesConsent: true,
    });
  });

  it('makes the codes of the published standard (RFC 6238)', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // "12345678901234567890"
    assert.equal(codeAt(secret, 1), '287082');
    assert.equal(codeAt(secret, Math.floor(1111111109 / 30)), '081804');
    const step = stepNow();
    assert.equal(matchingStep(secret, codeAt(secret, step)), step);
    assert.equal(matchingStep(secret, codeAt(secret, step), step), null); // Not twice
    assert.equal(matchingStep(secret, codeAt(secret, step - 5)), null);
  });
});

describe('profile, privacy and account', () => {
  let app: TestApp;
  let cloud: Awaited<ReturnType<typeof startFakeCloudinary>>;
  let asha: Person;
  let bela: Person;
  let admin: string;
  const call = async (method: string, route: string, token: string | undefined, body?: unknown, expected?: number) => {
    const res = await app.request(method, `/api${route}`, { token, body });
    if (expected !== undefined) assert.equal(res.status, expected, `${method} ${route}: ${JSON.stringify(res.body)}`);
    return res;
  };
  const profileOf = async (who: Person) => (await call('GET', '/patient/dashboard', who.token, undefined, 200)).body.profile;
  const save = (who: Person, body: object, expected = 200) => call('PUT', '/patient/profile', who.token, body, expected);
  const login = (who: Person, extra = {}) => call('POST', '/auth/login', undefined, { email: who.email, password: who.password, ...extra });
  const newDoctor = async (name: string, approve = true) => {
    const email = `${name.toLowerCase()}@example.com`;
    const { body } = await call('POST', '/auth/register', undefined, {
      name, email, password: 'Test-Passw0rd-123', role: 'doctor', registrationNumber: 'R1', specialization: 'Cardiology',
    }, 201);
    if (approve) await call('PATCH', `/admin/doctors/${body.user.id}`, admin, { status: 'approved' }, 200);
    return { token: body.token as string, id: body.user.id as string, email };
  };

  before(async () => {
    cloud = await startFakeCloudinary();
    app = await startApp({ env: cloud.env });
    asha = await app.registerPatient();
    bela = await app.registerPatient();
    admin = (await call('POST', '/admin/login', undefined, { passcode: 'test-admin-passcode' })).body.token;
  });
  after(async () => {
    await app?.stop();
    await cloud?.close();
  });

  it('saves every personal field, only for its owner, and encrypted', async () => {
    const fields = {
      fullName: 'Asha MARKNAME', dateOfBirth: '1990-05-20', sex: 'prefer_not_to_say', bloodGroup: 'AB-',
      allergies: ['Penicillin', 'Peanuts'], existingConditions: ['Asthma'], previousSurgeries: ['MARKSURGERY 2019'], medicalNotes: 'MARKNOTE',
      emergencyContactName: 'MARKCONTACT', emergencyContactRelationship: 'sister',
    };
    await save(asha, { ...fields, phone: '+91 98765 43210', alternativePhone: '09876543211', emergencyContactPhone: '919876543212', emergencyContactPhone2: '' });
    const saved = await profileOf(asha);
    for (const [key, value] of Object.entries(fields)) assert.deepEqual(saved[key], value, key);
    assert.deepEqual([saved.phone, saved.alternativePhone, saved.emergencyContactPhone], ['9876543210', '9876543211', '9876543212']);
    assert.equal(saved.age, ageOn('1990-05-20'));
    assert.equal((await profileOf(bela)).medicalNotes, undefined);
    const raw = JSON.stringify(await rawDatabase(app.mongoUrl));
    assert.doesNotMatch(raw, /MARKNAME|MARKSURGERY|MARKNOTE|MARKCONTACT|9876543212/);
  });

  it('follows a changed date of birth, and ignores an age that is sent', async () => {
    await save(asha, { dateOfBirth: '2001-01-01', age: 99 });
    assert.equal((await profileOf(asha)).age, ageOn('2001-01-01'));
  });

  it('refuses values that cannot be right', async () => {
    const bad = [
      { dateOfBirth: '2999-01-01' }, { dateOfBirth: '1850-01-01' }, { dateOfBirth: '2001-02-30' }, { bloodGroup: 'C+' }, { sex: 'x' },
      { emergencyContactPhone: '108' }, { emergencyContactPhone: '112' }, { phone: '1234567890' }, { phone: '98765' }, { emergencyContactRelationship: 'boss' },
    ];
    const before = await profileOf(asha);
    for (const body of bad) await save(asha, body, 400);
    assert.deepEqual(await profileOf(asha), before);
    assert.match((await save(asha, { emergencyContactPhone: '108' }, 400)).body.error, /ambulance helpline/);
    await save(asha, { emergencyContactPhone2: '+91 108' }, 400);
    await save(asha, { fullName: '  ' }, 400);
    for (const emergencyContactRelationship of ['son', 'daughter', '']) await save(asha, { emergencyContactRelationship });
  });

  const list = async (path: string, key: string) => (await call('GET', `/locations${path}`, asha.token, undefined, 200)).body[key];
  const named = (rows: any[], name: string) => {
    const row = rows.find((r) => r.name === name);
    assert.ok(row, `${name} is in the list`);
    return row;
  };
  const vadodara = async () => {
    const state = named(await list('/states', 'states'), 'Gujarat').code;
    const district = named(await list(`/states/${state}/districts`, 'districts'), 'Vadodara').code;
    const talukas = `/states/${state}/districts/${district}/talukas`;
    const taluka = named(await list(talukas, 'talukas'), 'Vadodara East').code;
    const place = named(await list(`${talukas}/${taluka}/places`, 'places'), 'Vadodara');
    return { place, address: { countryCode: 'IN', stateCode: state, districtCode: district, talukaCode: taluka, placeCode: place.code } };
  };

  it('leads from country to PIN code, for every state', async () => {
    assert.equal((await list('/countries', 'countries'))[0].name, 'India');
    const states = await list('/states', 'states');
    assert.equal(states.length, 36);
    for (const { code, name } of states) assert.ok((await list(`/states/${code}/districts`, 'districts')).length > 0, name);
    assert.ok((await vadodara()).place.pins.includes('390001'));
    await call('GET', '/locations/states/..%2Findex/districts', asha.token, undefined, 404);
    await call('GET', '/locations/states', undefined, undefined, 401);
  });

  it('finds places by PIN code', async () => {
    const matches = await list('/pincodes/390001', 'matches');
    assert.ok(matches.every((m: any) => m.district.name === 'Vadodara' && m.places.length > 0));
    assert.deepEqual(await list('/pincodes/999999', 'matches'), []);
    await call('GET', '/locations/pincodes/12', asha.token, undefined, 400);
  });

  it('saves an address with names from the directory, and refuses a PIN code from elsewhere', async () => {
    const { address } = await vadodara();
    await save(asha, { address: { ...address, pincode: '390001', line: 'MARKHOUSE 12', state: 'Kerala' } });
    const { address: saved, district } = await profileOf(asha);
    assert.deepEqual(
      [saved.state, saved.district, saved.taluka, saved.place, saved.pincode, saved.pincodeListed, saved.line, district],
      ['Gujarat', 'Vadodara', 'Vadodara East', 'Vadodara', '390001', true, 'MARKHOUSE 12', 'Vadodara'],
    );
    assert.match((await save(asha, { address: { ...address, pincode: '380001' } }, 400)).body.error, /does not belong to Vadodara/);
    await save(asha, { address: { ...address, pincode: '' } }, 400);
    await save(asha, { address: { ...address, talukaCode: '1', pincode: '390001' } }, 404);
    assert.deepEqual((await profileOf(asha)).address, saved);
    await save(bela, { address: { countryCode: 'GB', state: 'England', place: 'Leicester', pincode: 'LE1 1AA' } });
    assert.equal((await profileOf(bela)).address.country, 'United Kingdom');
    await save(bela, { address: null });
    assert.equal((await profileOf(bela)).address, undefined);
  });

  it('verifies the email address with a code that works once', async () => {
    const mail = await startApp({ env: { OTP_LOG_TO_CONSOLE: 'true', NODE_ENV: 'test', DISABLE_HMR: 'true', TEST_COOLDOWN_MS: '3000' } });
    try {
      const { token } = await mail.registerPatient();
      const ask = (method: string, path = '', body?: object) => mail.request(method, `/api/account/email${path}`, { token, body });
      const codes = () => [...mail.output().matchAll(/email code\] (\d{6})/g)].map((m) => m[1]);
      const newCode = async (n: number) => {
        assert.equal((await ask('POST', '/send-code', {})).status, 200);
        for (let i = 0; i < 60 && codes().length < n; i += 1) await new Promise((r) => setTimeout(r, 50));
        return codes()[n - 1];
      };
      assert.equal((await ask('GET')).body.verified, false);
      assert.equal((await ask('POST', '/confirm', { code: '123456' })).status, 400); // Nothing was sent yet
      const first = await newCode(1);
      const early = await ask('POST', '/send-code', {});
      assert.equal(early.status, 429); // One email a minute, here shortened
      const wrong = String((Number(first) + 1) % 1_000_000).padStart(6, '0');
      for (let i = 0; i < 5; i += 1) assert.equal((await ask('POST', '/confirm', { code: wrong })).status, 403);
      assert.equal((await ask('POST', '/confirm', { code: first })).status, 400); // Too many wrong tries
      await new Promise((r) => setTimeout(r, early.body.retryAfter * 1000));
      const second = await newCode(2);
      const done = await ask('POST', '/confirm', { code: second });
      assert.deepEqual([done.status, done.body.verified], [200, true]);
      assert.ok(!JSON.stringify(done.body).includes('hash'));
      assert.equal((await ask('POST', '/send-code', {})).status, 409);
      assert.equal((await ask('POST', '/confirm', { code: second })).status, 400);
      assert.equal((await ask('GET')).body.verified, true);
    } finally {
      await mail.stop();
    }
  });

  it('says when email is not set up, and never claims that an address is verified', async () => {
    const { body } = await call('GET', '/account/email', asha.token, undefined, 200);
    assert.deepEqual([body.verified, body.available], [false, false]);
    await call('POST', '/account/email/send-code', asha.token, {}, 503);
    // The account is made without an email service, which is then switched on but cannot be reached
    const first = await startApp();
    const { token } = await first.registerPatient();
    await first.stop({ keepDatabase: true });
    const provider = {
      EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'k', EMAIL_FROM: 'a@example.com', APP_URL: 'https://svayu.example',
      TEST_BREVO_URL: 'http://127.0.0.1:1', NODE_ENV: 'test', DISABLE_HMR: 'true', OTP_LOG_TO_CONSOLE: 'true',
    };
    const mail = await startApp({ env: provider, mongoUrl: first.mongoUrl });
    try {
      assert.equal((await mail.request('POST', '/api/account/email/send-code', { token, body: {} })).status, 502);
      assert.doesNotMatch(mail.output(), /email code\]|patient1@/);
    } finally {
      await mail.stop();
    }
  });

  it('gives every post office of a PIN code, with its place in the lists', async () => {
    const offices = await list('/pincodes/391760', 'postOffices');
    assert.equal(offices.length, 20);
    assert.ok(offices.every((o: any) => o.state.name === 'Gujarat' && o.district.name === 'Vadodara' && o.taluka.name === 'Vaghodia'));
    assert.ok(named(offices, 'Vaghodia').district.code);
    assert.ok(named(offices, 'Alva').place.code.startsWith('v'));
    for (const pin of ['380001', '395003', '700001', '110001', '560001']) assert.ok((await list(`/pincodes/${pin}`, 'postOffices')).length > 1, pin);
    assert.deepEqual(await list('/pincodes/999999', 'postOffices'), []);
  });

  it('accepts an address typed by hand, and checks what it can', async () => {
    const typed = { countryCode: 'IN', state: 'gujarat', district: 'Vadodara', place: 'Vaghodia', pincode: '391760', postOffice: 'Vaghodia' };
    await save(bela, { address: typed });
    const { address } = await profileOf(bela);
    assert.deepEqual([address.stateCode, address.place, address.pincodeListed, address.postOffice], ['', 'Vaghodia', true, 'Vaghodia']);
    assert.match((await save(bela, { address: { ...typed, state: 'Kerala' } }, 400)).body.error, /belongs to Gujarat/);
    await save(bela, { address: { ...typed, place: '' } }, 400);
    await save(bela, { address: { ...typed, pincode: '12' } }, 400);
    // Part from the lists, part typed: the office is not in the village list
    const office = named(await list('/pincodes/391760', 'postOffices'), 'Vaghodia');
    const mixed = { countryCode: 'IN', stateCode: office.state.code, districtCode: office.district.code, talukaCode: office.taluka.code, place: 'Vaghodia', pincode: '391760' };
    await save(bela, { address: { ...mixed, postOffice: 'Not an office' } });
    const saved = (await profileOf(bela)).address;
    assert.deepEqual([saved.taluka, saved.placeCode, saved.postOffice], ['Vaghodia', '', undefined]);
    assert.match((await save(bela, { address: { ...mixed, pincode: '380001' } }, 400)).body.error, /does not belong to Vaghodia, Vadodara/);
  });

  it('accepts a real PIN code that only the post office directory has', async () => {
    const wb = named(await list('/states', 'states'), 'West Bengal').code;
    const district = named(await list(`/states/${wb}/districts`, 'districts'), 'Kolkata').code;
    const [place] = await list(`/states/${wb}/districts/${district}/talukas/0/places`, 'places');
    assert.ok(!place.pins.includes('700001'));
    await save(bela, { address: { countryCode: 'IN', stateCode: wb, districtCode: district, talukaCode: '0', placeCode: place.code, pincode: '700001' } });
    assert.equal((await profileOf(bela)).address.pincodeListed, true);
  });

  it('a doctor sees only what is allowed in general and to that doctor, and loses it at once', async () => {
    const doctor = await newDoctor('Mehta');
    const other = await newDoctor('Pending', false);
    const id = (await profileOf(asha)).id;
    await call('POST', '/vitals', asha.token, { type: 'heart_rate', value: 70, unit: 'bpm' }, 201);
    const view = () => call('GET', `/doctor/patients/${id}`, doctor.token);

    await call('POST', '/patient/doctors', asha.token, { email: 'nobody@example.com', permissions: ALL }, 404);
    await call('POST', '/patient/doctors', asha.token, { email: other.email, permissions: ALL }, 404);
    await call('POST', '/patient/doctors', asha.token, { email: 'not-an-email' }, 400);
    assert.equal((await view()).status, 403); // Knowing the patient's id or email is not enough

    await call('POST', '/patient/doctors', asha.token, { email: doctor.email, permissions: { ...ALL, vitals: false } }, 201);
    assert.equal((await view()).status, 403); // The general switch is still off
    let [entry] = (await call('GET', '/patient/doctors', asha.token)).body.doctors;
    assert.deepEqual([entry.status, entry.specialization, entry.permissions.vitals], ['paused', 'Cardiology', false]);

    await call('PATCH', `/patient/doctors/${doctor.id}`, asha.token, { permissions: { ...ALL, vitals: false }, switchOnConsents: true }, 200);
    let seen = (await view()).body;
    assert.deepEqual([seen.allowed, seen.vitals], [{ ...ALL, vitals: false }, []]);
    await call('POST', `/doctor/patients/${id}/vitals`, doctor.token, { type: 'heart_rate', value: 70, unit: 'bpm' }, 403);

    await call('PATCH', `/patient/doctors/${doctor.id}`, asha.token, { permissions: ALL, switchOnConsents: true }, 200);
    assert.equal((await view()).body.vitals.length, 1);
    await save(asha, { shareVitalsConsent: false }); // One general switch closes it for every doctor
    seen = (await view()).body;
    assert.deepEqual([seen.vitals, seen.allowed.medicines], [[], true]);
    [entry] = (await call('GET', '/patient/doctors', asha.token)).body.doctors;
    assert.deepEqual([entry.status, entry.permissions.vitals, entry.allowedNow.vitals], ['active', true, false]);

    await call('DELETE', `/patient/doctors/${doctor.id}`, bela.token, undefined, 404); // Not hers to change
    await call('PATCH', `/patient/doctors/${doctor.id}`, bela.token, { permissions: ALL }, 404);
    await call('DELETE', `/patient/doctors/${doctor.id}`, asha.token, undefined, 200);
    assert.equal((await view()).status, 403);
  });

  it('remembers each consent change with its time, for its owner only', async () => {
    const profile = await profileOf(asha);
    assert.equal(profile.shareVitalsConsent, false);
    assert.ok(Date.parse(profile.consentChangedAt.shareVitalsConsent) > Date.now() - 60_000);
    const { history } = (await call('GET', '/patient/privacy-history', asha.token, undefined, 200)).body;
    const has = (action: string, detail: RegExp) => assert.ok(history.some((h: any) => h.action === action && detail.test(h.detail)), action);
    has('CONSENT_GIVEN', /Health vitals/);
    has('CONSENT_WITHDRAWN', /Health vitals/);
    has('DOCTOR_ACCESS_GRANTED', /Mehta/);
    has('DOCTOR_ACCESS_REMOVED', /Mehta/);
    has('DOCTOR_READ', /./);
    const count = history.length;
    await save(asha, { shareVitalsConsent: false }); // No change, so no entry
    assert.equal((await call('GET', '/patient/privacy-history', asha.token)).body.history.length, count);
    assert.deepEqual((await call('GET', '/patient/privacy-history', bela.token)).body.history, []);
  });

  it('shows the photo to its owner only', async () => {
    const form = new FormData();
    form.append('file', new Blob([PNG]), 'me.png');
    const sent = await fetch(`${app.url}/api/uploads/profile`, { method: 'POST', headers: { Authorization: `Bearer ${asha.token}` }, body: form });
    assert.equal(sent.status, 201);
    const photo = await fetch(`${app.url}/api/patient/photo`, { headers: { Authorization: `Bearer ${asha.token}` } });
    assert.deepEqual([photo.status, photo.headers.get('content-type')], [200, 'image/png']);
    await call('GET', '/patient/photo', bela.token, undefined, 404);
  });

  it('lists devices, and signs out one or all of them', async () => {
    const phone = (await login(asha)).body.token;
    const { sessions } = (await call('GET', '/account/sessions', asha.token, undefined, 200)).body;
    assert.deepEqual([sessions.length, sessions.filter((s: any) => s.current).length], [2, 1]);
    assert.ok(!JSON.stringify(sessions).includes(phone));
    const { id } = sessions.find((s: any) => !s.current);
    await call('DELETE', `/account/sessions/${id}`, bela.token, undefined, 404);
    await call('DELETE', `/account/sessions/${id}`, asha.token, undefined, 200);
    await call('GET', '/patient/dashboard', phone, undefined, 401);
    await call('GET', '/patient/dashboard', asha.token, undefined, 200);
    const again = (await login(asha)).body.token;
    await call('POST', '/account/sessions/end-all', asha.token, {}, 200);
    for (const token of [again, asha.token]) await call('GET', '/patient/dashboard', token, undefined, 401);
    asha.token = (await login(asha)).body.token;
  });

  it('changes the password only with the current one, and signs out other devices', async () => {
    const other = (await login(asha)).body.token;
    await call('POST', '/account/password', asha.token, { currentPassword: 'wrong', newPassword: 'Another-Passw0rd' }, 403);
    await call('POST', '/account/password', asha.token, { currentPassword: asha.password, newPassword: 'short' }, 400);
    const { body } = await call('POST', '/account/password', asha.token, { currentPassword: asha.password, newPassword: 'Another-Passw0rd' }, 200);
    for (const token of [other, asha.token]) await call('GET', '/patient/dashboard', token, undefined, 401);
    assert.equal((await login(asha)).status, 401);
    Object.assign(asha, { token: body.token, password: 'Another-Passw0rd' });
    await profileOf(asha);
    assert.equal((await login(asha)).status, 200);
  });

  it('two-step sign-in asks for a code, once it was set up correctly', async () => {
    await call('POST', '/account/two-factor/start', bela.token, { password: 'wrong' }, 403);
    const { secret, uri } = (await call('POST', '/account/two-factor/start', bela.token, { password: bela.password }, 200)).body;
    assert.match(uri, /^otpauth:\/\/totp\//);
    assert.ok((await login(bela)).body.token); // Not on yet
    await call('POST', '/account/two-factor/confirm', bela.token, { code: '000000' }, 403);
    const { recoveryCodes } = (await call('POST', '/account/two-factor/confirm', bela.token, { code: codeAt(secret, stepNow()) }, 200)).body;
    assert.equal(recoveryCodes.length, 8);

    const asked = await login(bela);
    assert.deepEqual([asked.status, asked.body], [200, { twoFactorRequired: true }]);
    assert.equal((await login(bela, { code: '000000' })).status, 401);
    const next = codeAt(secret, stepNow() + 1);
    assert.ok((await login(bela, { code: next })).body.token);
    assert.equal((await login(bela, { code: next })).status, 401); // Used
    assert.ok((await login(bela, { code: recoveryCodes[0].toLowerCase() })).body.token);
    assert.equal((await login(bela, { code: recoveryCodes[0] })).status, 401); // Used

    const exported = JSON.stringify((await call('GET', '/account/export/all', bela.token, undefined, 200)).body);
    const raw = JSON.stringify(await rawDatabase(app.mongoUrl));
    for (const text of [exported, raw, app.output()]) assert.ok(!text.includes(secret) && !text.includes(recoveryCodes[1]));
    assert.equal((await call('POST', '/account/two-factor/disable', bela.token, { password: bela.password })).body.codeNeeded, true);
    await call('POST', '/account/two-factor/disable', bela.token, { password: bela.password, code: recoveryCodes[1] }, 200);
    assert.ok((await login(bela)).body.token);
  });

  it('exports the patient’s own data without secrets or anyone else’s records', async () => {
    const all = (await call('GET', '/account/export/all', asha.token, undefined, 200)).body;
    assert.equal(all.vitals.length, 1);
    assert.equal(all.profile.medicalNotes, 'MARKNOTE');
    const text = JSON.stringify(all);
    assert.doesNotMatch(text, /password|sessionVersion|publicId/i);
    assert.ok(!text.includes(bela.email));
    const csv = (await call('GET', '/account/export/vitals', asha.token, undefined, 200)).body;
    assert.match(csv, /heart_rate,70/);
    assert.match((await call('GET', '/account/export/reports', asha.token, undefined, 200)).body, /^\uFEFF?Report date,/);
    await call('GET', '/account/export/all', undefined, undefined, 401);
  });

  it('erases nothing without the password and the typed word', async () => {
    const refused: Array<[object | undefined, number]> = [
      [undefined, 400], [{ password: asha.password }, 400], [{ password: asha.password, confirm: 'delete' }, 400], [{ password: 'wrong', confirm: 'DELETE' }, 403],
    ];
    for (const [body, status] of refused) await call('DELETE', '/patient/data', asha.token, body, status);
    const { id } = await profileOf(asha);
    await call('DELETE', '/patient/data', asha.token, { password: asha.password, confirm: 'DELETE' }, 200);
    assert.ok(!JSON.stringify(await rawDatabase(app.mongoUrl)).includes(id)); // Sessions and photo too
    await profileOf(bela);
  });
});
