/** Every Svayu module from its API to MongoDB, with stand-ins for Gemini and Cloudinary. */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { withholdDosesInDiet } from '../server/services/aiSafety.ts';
import { PNG, startFakeCloudinary } from './fakeCloudinary.ts';
import { type FakeAi, startApp, startFakeAi, type TestApp } from './helpers.ts';
import { ageOn } from '../server/services/patientDefaults.ts';

describe('modules', () => {
  let app: TestApp;
  let ai: FakeAi;
  let cloud: Awaited<ReturnType<typeof startFakeCloudinary>>;
  let asha: string;
  let bela: string;
  let admin: string;

  /** Sends a request, checks its status and returns the answer. */
  const call = async (method: string, url: string, body?: unknown, status = 200, token = asha) => {
    const res = await app.request(method, url, { token, body });
    assert.equal(res.status, status, `${method} ${url}: ${JSON.stringify(res.body).slice(0, 300)}`);
    return res.body;
  };
  const dashboard = (token = asha) => call('GET', '/api/patient/dashboard', undefined, 200, token);
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format();
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

  before(async () => {
    [cloud, ai] = await Promise.all([startFakeCloudinary(), startFakeAi()]);
    app = await startApp({ aiUrl: ai.url, env: cloud.env });
    asha = (await app.registerPatient()).token;
    bela = (await app.registerPatient()).token;
    admin = (await call('POST', '/api/admin/login', { passcode: 'test-admin-passcode' })).token;
  });
  after(async () => {
    await app?.stop();
    await cloud?.close();
    await ai?.close();
  });

  it('profile: is created with the account, updated and read back', async () => {
    assert.equal((await dashboard()).profile.fullName, 'Test Patient 1');
    await call('PUT', '/api/patient/profile', { dateOfBirth: '1985-01-01', age: 5, district: 'Surat', allergies: ['Penicillin'], language: 'gu' });
    const { profile } = await dashboard();
    assert.deepEqual([profile.age, profile.district, profile.allergies, profile.language], [ageOn('1985-01-01'), 'Surat', ['Penicillin'], 'gu']);
    assert.equal(profile.fullName, 'Test Patient 1');
    await call('PUT', '/api/patient/profile', { dateOfBirth: '2999-01-01' }, 400);
    assert.equal((await dashboard(bela)).profile.district === 'Surat', false);
  });

  it('reports: file, analysis, history and timeline belong together', async () => {
    ai.answer = {
      reportDate: '2026-12-01',
      reportType: 'CBC',
      title: 'Blood count',
      labName: 'Lab',
      extractedFacts: [
        { testName: 'Iron', result: '60 mg', numericValue: 60, unit: 'mg', referenceRange: '50 mg to 170 mg', status: 'normal', explanation: 'Take 65 mg daily.' },
      ],
      aiExplanation: 'You could take 500 mg of a tablet.',
      comparisonNote: '',
      doctorQuestions: ['Do I need 2 tablets?'],
    };
    const { report } = await call('POST', '/api/ai/report-analyze', { fileBase64: PNG.toString('base64'), fileName: 'a.png' }, 201);
    assert.ok(report.uploadId);
    // As printed in the report, while the AI's own words lose their medicine amounts
    assert.deepEqual([report.extractedFacts[0].result, report.extractedFacts[0].referenceRange], ['60 mg', '50 mg to 170 mg']);
    assert.ok(!/\d/.test(report.aiExplanation + report.doctorQuestions + report.extractedFacts[0].explanation));
    const data = await dashboard();
    assert.equal(data.medicalReports[0].id, report.id);
    assert.ok(data.timelineEvents.some((e: any) => e.category === 'report' && e.title.includes('Blood count')));
    await call('POST', '/api/ai/report-analyze', { textContent: 'Hb 12' }, 201);
    assert.match(JSON.stringify(ai.requests.at(-1)), /Iron=60 mg/); // Compared with the history
    await call('POST', '/api/ai/report-analyze', {}, 400);
    await call('DELETE', `/api/reports/${report.id}`, undefined, 200, bela);
    assert.equal((await dashboard()).medicalReports.length, 2);
    await call('DELETE', `/api/reports/${report.id}`);
    assert.equal((await dashboard()).medicalReports.length, 1);
    await call('GET', `/api/uploads/${report.uploadId}/access`, undefined, 404);
  });

  it('medicines: added, changed, answered, counted and deleted', async () => {
    const { medicine } = await call(
      'POST',
      '/api/medicines',
      { name: 'Metformin', strength: '500 mg', prescribedDose: '1 tablet', reminderTimes: ['20:00', '08:00'], startDate: today() },
      201,
    );
    assert.deepEqual(medicine.reminderTimes, ['08:00', '20:00']);
    await call('POST', '/api/medicines', { name: 'No dose' }, 400);
    await call('PUT', `/api/medicines/${medicine.id}`, { strength: '850 mg' });
    const dose = { medicineId: medicine.id, reminderTime: '08:00', date: today() };
    await call('POST', '/api/medicines/log', { ...dose, status: 'taken' }, 201);
    const { daily } = await call('GET', '/api/reminders/reports?range=weekly');
    assert.equal(daily.length, 7);
    assert.deepEqual([daily[6].date, daily[6].medExpected, daily[6].medTaken, daily[6].medAdherence], [today(), 2, 1, 50]);
    const data = await dashboard();
    assert.equal(data.medicines[0].strength, '850 mg');
    assert.ok(data.timelineEvents.some((e: any) => e.title.includes('Metformin')));

    await call('PUT', `/api/medicines/${medicine.id}`, { strength: 'x' }, 404, bela);
    await call('POST', '/api/medicines/log', { ...dose, status: 'taken' }, 404, bela);
    await call('DELETE', `/api/medicines/${medicine.id}`, undefined, 404, bela);
    await call('DELETE', `/api/medicines/${medicine.id}`);
    assert.equal((await dashboard()).medicines.length, 0);

    const all = await call('GET', '/api/medicines/reference');
    const some = await call('GET', '/api/medicines/reference?q=paracetamol');
    assert.ok(all.medicines.length > some.medicines.length && some.medicines.length > 0);
  });

  it('prescriptions: scanned, confirmed by the patient, and deleted with the file', async () => {
    ai.answer = { doctorName: 'Dr Shah', medicines: [{ name: 'Amoxicillin', strength: '250 mg', prescribedDose: '1 capsule', frequency: '', foodTiming: 'after_food', instructions: '' }] };
    const scan = await call('POST', '/api/ai/prescription-scan', { imageBase64: PNG.toString('base64') });
    const url = `/api/prescriptions/${scan.prescriptionId}`;
    await call('PATCH', `${url}/confirm`, undefined, 404, bela);
    await call('PATCH', `${url}/confirm`);
    const { prescriptions } = await call('GET', '/api/prescriptions');
    assert.equal(prescriptions[0].verificationStatus, 'confirmed_by_patient');
    await call('DELETE', url, undefined, 404, bela);
    await call('DELETE', url);
    await call('GET', `/api/uploads/${prescriptions[0].uploadId}/access`, undefined, 404);
  });

  it('a late answer keeps its own time and never replaces a newer one', async () => {
    const { medicine } = await call('POST', '/api/medicines', { name: 'Late', prescribedDose: '1', reminderTimes: ['09:00'] }, 201);
    const answer = (status: string, more = {}, token = asha) =>
      call('POST', '/api/medicines/log', { medicineId: medicine.id, reminderTime: '09:00', date: today(), status, ...more }, 201, token);
    const snooze = await answer('delayed', { snoozeMinutes: 10, answeredAt: ago(30) });
    assert.ok(Date.parse(snooze.log.snoozedUntil) < Date.now(), 'the snooze is counted from when it was chosen');
    assert.equal((await answer('taken')).log.status, 'taken');
    assert.equal((await answer('skipped_instructed', { answeredAt: ago(5) })).log.status, 'taken');
    assert.equal((await answer('pending')).log.status, 'taken');
    assert.equal((await answer('skipped_instructed')).log.status, 'skipped_instructed');
    assert.equal((await dashboard()).medicationLogs.filter((l: any) => l.medicineId === medicine.id).length, 1);
  });

  it('reminders: water and early water are counted once, and taken back when changed', async () => {
    const glasses = async () => (await dashboard(bela)).foodLogs.filter((f: any) => f.mealType === 'water').length;
    const water = (status: string) =>
      call('POST', '/api/reminders/water/log', { scheduledTime: '10:00', date: today(), status }, 201, bela);
    const counts: number[] = [];
    for (const status of ['completed', 'completed', 'skipped', 'completed']) {
      await water(status);
      counts.push(await glasses());
    }
    assert.deepEqual(counts, [1, 1, 0, 1]);

    const early = (await dashboard(bela)).dietReminders.find((r: any) => r.mealType === 'early_water');
    const diet = (status: string, more = {}) =>
      call('POST', '/api/reminders/diet/log', { reminderId: early.id, date: today(), status, ...more }, 201, bela);
    await diet('snoozed', { snoozeMinutes: 10 });
    assert.equal(await glasses(), 1);
    await diet('completed');
    assert.equal(await glasses(), 2);
    await diet('skipped');
    assert.equal(await glasses(), 1);
    assert.equal((await dashboard(bela)).dietReminderLogs.length, 1);
    await call('POST', '/api/reminders/diet/log', { reminderId: early.id, status: 'completed' }, 404); // Asha's session
  });

  it('reminders: settings are saved, and impossible ones refused', async () => {
    await call('PUT', '/api/reminders/water-config', { enabled: true, intervalMinutes: 90, dailyGoalGlasses: 9 });
    await call('PUT', '/api/reminders/water-config', { intervalMinutes: 1 }, 400);
    await call('PUT', '/api/reminders/prefs', { language: 'hi', defaultSnoozeMinutes: 15, timezone: 'Asia/Dubai' });
    await call('PUT', '/api/reminders/prefs', { timezone: 'Mars/Base' }, 400);
    const lunch = (await dashboard()).dietReminders.find((r: any) => r.mealType === 'lunch');
    await call('PUT', `/api/reminders/diet/${lunch.id}`, { time: '12:45', enabled: true });
    await call('PUT', `/api/reminders/diet/${lunch.id}`, { time: '12:45' }, 404, bela);
    const data = await dashboard();
    assert.deepEqual([data.waterConfig.intervalMinutes, data.waterConfig.dailyGoalGlasses], [90, 9]);
    assert.deepEqual([data.notificationPrefs.language, data.notificationPrefs.timezone], ['hi', 'Asia/Dubai']);
    assert.equal(data.dietReminders.find((r: any) => r.id === lunch.id).time, '12:45');
    await call('PUT', '/api/reminders/prefs', { timezone: 'Asia/Kolkata' });
  });

  it('nutrition: foods, meals, recipes and progress', async () => {
    const { foods, totalCount } = await call('GET', '/api/nutrition/foods?q=rotla&limit=5');
    assert.ok(totalCount > 600 && foods.length > 0);
    const [food] = foods;
    const { recipe } = await call(
      'POST',
      '/api/nutrition/custom-recipe',
      { name: 'My thali', servings: 2, ingredients: [{ foodId: food.id, grams: 200 }] },
      201,
    );
    assert.equal(recipe.ingredients[0].calories, Math.round(food.calories * 2));
    const search = (token: string) => call('GET', '/api/nutrition/foods?q=My%20thali', undefined, 200, token);
    assert.equal((await search(asha)).filteredCount, 1);
    assert.equal((await search(bela)).filteredCount, 0);
    assert.equal((await call('GET', '/api/nutrition/recipes')).recipes.length, 1);

    const { log } = await call('POST', '/api/nutrition/log', { mealType: 'lunch', foodName: food.name, calories: 320, proteinG: 9 }, 201);
    await call('POST', '/api/nutrition/log', { mealType: 'lunch', foodName: 'x', calories: -1 }, 400);
    const { daily } = await call('GET', '/api/nutrition/progress?range=monthly');
    assert.equal(daily.length, 30);
    assert.deepEqual([daily[29].calories, daily[29].mealsLogged], [320, 1]);
    await call('DELETE', `/api/nutrition/log/${log.id}`, undefined, 404, bela);
    await call('DELETE', `/api/nutrition/log/${log.id}`);
    await call('DELETE', `/api/nutrition/recipes/${recipe.id}`, undefined, 404, bela);
    await call('DELETE', `/api/nutrition/recipes/${recipe.id}`);
    assert.equal((await search(asha)).filteredCount, 0);
    await call('PUT', '/api/nutrition/preferences', { favouriteFoodIds: [food.id] });
    assert.equal((await call('GET', '/api/nutrition/foods?favOnly=true')).filteredCount, 1);

    ai.answer = { foodName: 'Khichdi', calories: 210, healthNote: 'Take 500 mg after it.' };
    const guess = await call('POST', '/api/ai/food-analyze', { query: 'khichdi' });
    assert.ok(guess.foodName === 'Khichdi' && !guess.healthNote.includes('500'));
  });

  it('nutrition: a weekly plan by hand is edited, copied into the reminders and deleted', async () => {
    const [a, b, c] = (await call('GET', '/api/nutrition/foods?limit=3')).foods;
    const entry = (f: any) => [{ foodId: f.id, grams: 100 }];
    const plan = (foodId: string) => ({
      days: [{ day: 'Monday', meals: { breakfast: [{ foodId, grams: 100 }], morningSnack: entry(b), snack: entry(c) } }],
    });
    const refused = await call('POST', '/api/nutrition/diet-plan/manual', plan('no-such-food'), 400);
    assert.match(refused.error, /no longer in the food list/);
    const { plan: made } = await call('POST', '/api/nutrition/diet-plan/manual', plan(a.id), 201);
    const url = `/api/nutrition/diet-plan/${made.id}`;
    await call('PUT', url, { weekNumber: 1, dayIndex: 0, mealSlot: 'lunch', mealText: 'Dal and rice' });
    await call('PUT', url, { title: 'Stolen' }, 404, bela);

    await call('POST', '/api/reminders/diet/sync-plan');
    const food = async () =>
      Object.fromEntries((await dashboard()).dietReminders.map((r: any) => [r.mealType, r.recommendedFood]));
    const synced = await food();
    assert.ok(synced.mid_morning.includes(b.name) && synced.evening_snack.includes(c.name)); // Not the same snack twice
    assert.equal(synced.lunch, 'Dal and rice');
    await call('POST', `${url}/apply-reminders`, { weekNumber: 1, dayIndex: 0 });
    await call('POST', '/api/reminders/diet/apply-suggestions', { meals: [{ mealType: 'dinner', foodName: 'Khichdi' }] });
    assert.equal((await food()).dinner, 'Khichdi');
    await call('DELETE', url, undefined, 404, bela);
    await call('DELETE', url);
    assert.equal((await dashboard()).dietPlans.length, 0);
  });

  it('nutrition: an AI plan is saved without medicine amounts', async () => {
    const day = { day: 'Monday', breakfast: 'Poha', lunch: 'Dal', snack: 'Chana', dinner: 'Khichdi' };
    ai.answer = {
      dailyCalories: 1800,
      notes: 'Keep sodium under 2000 mg. Take metformin 500 mg at night.',
      weeks: [{ weekNumber: 1, days: [day] }],
    };
    const res = await call('POST', '/api/ai/diet-plan', { condition: 'Diabetes', weeksCount: 1 }, 201);
    const [saved] = (await dashboard()).dietPlans;
    assert.equal(saved.id, res.plan.id);
    assert.ok(saved.notes.includes('2000 mg') && !saved.notes.includes('500'), saved.notes);
    assert.equal(withholdDosesInDiet('नमक 5 mg से कम। दवा 500 mg लें।', 'hi').includes('500'), false);
  });

  it('vitals: readings, BMI, history and typing mistakes', async () => {
    const add = (type: string, value: number, unit: string, more = {}, status = 201) =>
      call('POST', '/api/vitals', { type, value, unit, ...more }, status);
    await add('height', 170, 'cm');
    const { autoBmi } = await add('weight', 68, 'kg');
    assert.equal(autoBmi.value, 23.5);
    await add('blood_pressure', 122, 'mmHg', { valueSecondary: 81, measuredAt: '2026-11-01T08:00:00Z' });
    await add('temperature', 99, '°F');
    await add('blood_glucose', 5.5, 'mmol/L');
    for (const [type, value, unit, more] of [
      ['heart_rate', 7200, 'BPM', {}],
      ['temperature', 99, '°C', {}],
      ['spo2', 980, '%', {}],
      ['blood_pressure', 120, 'mmHg', {}],
      ['blood_pressure', 80, 'mmHg', { valueSecondary: 120 }],
    ] as const) {
      const { error } = await add(type, value, unit, more, 400);
      assert.match(error, /between|both|higher/);
    }
    const history = await call('GET', '/api/patient/records/vitals');
    assert.equal(history.records.length, 6);
    assert.equal((await dashboard()).profile.weightKg, 68);
    ai.answer = { overview: 'Steady. Take 5 mg.', trends: ['Stable'], abnormalReadings: [], nextSteps: [] };
    const analysis = await call('POST', '/api/ai/vitals-analysis', {});
    assert.ok(analysis.trends[0] === 'Stable' && !analysis.overview.includes('5 mg'));
  });

  it('hospitals: added, verified, imported and exported', async () => {
    const asAdmin = (method: string, url: string, body?: unknown, status = 200) => call(method, url, body, status, admin);
    const { hospital } = await asAdmin(
      'POST',
      '/api/admin/hospitals',
      { name: 'New Clinic', type: 'Private', district: 'Surat', address: 'Ring Road', phone: '0261-1', specialties: ['Surgeon'] },
      201,
    );
    assert.deepEqual([hospital.verificationStatus, hospital.lat], ['pending', undefined]); // No invented position
    const verified = async () =>
      (await call('GET', '/api/hospitals?district=Surat&verifiedOnly=true')).hospitals.map((h: any) => h.name);
    assert.ok(!(await verified()).includes('New Clinic'));
    await asAdmin('PATCH', `/api/admin/hospitals/${hospital.id}/verify`, { status: 'verified' });
    assert.ok((await verified()).includes('New Clinic'));

    const file = (rows: string) => `name,district,address,phone,verificationStatus,lat,lng\n${rows}`;
    const load = (csvText: string, more = {}) => asAdmin('POST', '/api/admin/hospitals/bulk-csv', { csvText, ...more }, 201);
    const first = await load(file('"=Bad, ""Name""",Surat,"Line, 1",+91 261,verified,,\nNew Clinic,Surat,Moved,0261-2,verified,21.1,72.8\n,Surat,,,,,'), {
      updateDuplicates: true,
    });
    assert.deepEqual([first.addedCount, first.updatedCount, first.errorCount], [1, 1, 1]);
    const surat = (await call('GET', '/api/hospitals?district=Surat')).hospitals;
    const imported = surat.find((h: any) => h.name.startsWith('=Bad'));
    assert.deepEqual([imported.verificationStatus, imported.lat], ['pending', undefined]); // A file cannot verify itself
    const updated = surat.find((h: any) => h.name === 'New Clinic');
    assert.deepEqual([updated.verificationStatus, updated.address, updated.lat], ['verified', 'Moved', 21.1]);
    assert.equal((await load(file('Sure,Surat,A,1,,,'), { defaultVerificationStatus: 'verified' })).addedCount, 1);
    assert.ok((await verified()).includes('Sure'));

    const csv = await asAdmin('GET', '/api/admin/hospitals/export-csv');
    assert.match(csv, /"'=Bad, ""Name"""/); // Cannot run as a formula in a spreadsheet
    assert.ok(csv.includes('+91 261'));
    const again = await load(csv);
    assert.equal(again.errorCount, 0);
    assert.equal(again.addedCount, 1); // Only the protected name differs
    await call('GET', '/api/admin/hospitals/export-csv', undefined, 403);
    assert.ok((await call('GET', '/api/meta/districts')).districts.length >= 33);
  });

  it('summary: reaches the doctor only after approval, and the patient sees the review', async () => {
    const made = await call(
      'POST',
      '/api/auth/register',
      { name: 'Doctor Rao', email: 'rao@example.com', password: 'A-long-enough-1', role: 'doctor', registrationNumber: 'T-1' },
      201,
    );
    const doctor = made.token;
    await call('PATCH', `/api/admin/doctors/${made.user.id}`, { status: 'approved' }, 200, admin);
    ai.answer = {
      extractedFacts: ['BP 122/81'],
      aiObservations: ['Consider 10 mg more'],
      medicationsList: ['Metformin 500 mg, 1 tablet'],
      questionsForDoctor: [],
    };
    const { summary } = await call('POST', '/api/ai/doctor-summary', { language: 'en' }, 201);
    assert.deepEqual(summary.medicationsList, ['Metformin 500 mg, 1 tablet']); // The patient's own prescription
    assert.ok(!summary.aiObservations[0].includes('10 mg'));
    await call('POST', '/api/patient/doctors', { email: 'rao@example.com', switchOnConsents: true }, 201);
    const record = `/api/doctor/patients/${(await dashboard()).profile.id}`;
    const seen = () => call('GET', record, undefined, 200, doctor);
    const review = (status: number, token = doctor) =>
      call('PATCH', `${record}/summaries/${summary.id}/review`, undefined, status, token);
    assert.equal((await seen()).summaries.length, 0);
    await review(404);
    await call('PATCH', `/api/doctor-summary/${summary.id}/approve`, undefined, 404, bela);
    await call('PATCH', `/api/doctor-summary/${summary.id}/approve`);
    assert.equal((await seen()).summaries.length, 1);
    await review(403, asha);
    await review(200);
    const [report] = (await dashboard()).medicalReports;
    await call('PATCH', `${record}/reports/${report.id}/review`, undefined, 200, doctor);
    const data = await dashboard();
    assert.ok(data.doctorSummaries[0].reviewedAt);
    assert.equal(data.medicalReports[0].doctorReviewStatus, 'reviewed');
    assert.ok(data.timelineEvents.some((e: any) => e.category === 'doctor_visit'));

    await call('PUT', '/api/patient/profile', { shareReportsConsent: false, shareSummariesConsent: false });
    await review(403);
    await call('PATCH', `${record}/reports/${report.id}/review`, undefined, 403, doctor);
    await call('PATCH', `/api/doctor-summary/${summary.id}/approve`, undefined, 403);
  });
});
