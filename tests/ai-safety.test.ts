import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { CURATED } from '../server/knowledge/curated.ts';
import { findKnowledge, toSources } from '../server/knowledge/index.ts';
import { matchesAllergy, withholdDoses } from '../server/services/aiSafety.ts';
import { startApp, startFakeAi, type FakeAi, type TestApp } from './helpers.ts';

describe('medicine amounts', () => {
  it('are removed in every language', () => {
    for (const text of [
      'Take 500 mg now',
      'take 1-2 tablets',
      '650mg twice',
      '૫૦૦ મિગ્રા લો',
      '2 ગોળી લો',
      '५०० मिग्रा लें',
      '1 गोली लें',
    ]) {
      assert.match(withholdDoses(text, 'en'), /ask your doctor/, text);
    }
  });
  it('leaves laboratory values, water and food alone', () => {
    for (const text of ['Glucose 110 mg/dL', 'Drink 250 ml water', '100 g dal', 'BP 140/90 mmHg', 'for 3 days']) {
      assert.equal(withholdDoses(text, 'en'), text);
    }
  });
  it('recognises an allergy in a medicine name', () => {
    assert.ok(matchesAllergy(['Crocin', 'Paracetamol'], ['paracetamol']));
    assert.ok(!matchesAllergy(['Crocin'], ['Penicillin', '']));
  });
});

describe('trusted sources', () => {
  it('match a symptom in English, Gujarati and Hindi, and never guess', async () => {
    for (const text of ['I have a fever', 'મને તાવ છે', 'मुझे बुखार है']) {
      assert.ok(
        (await findKnowledge(text, 'en')).some((k) => k.id === 'medlineplus-fever'),
        text,
      );
    }
    assert.deepEqual(await findKnowledge('my toenail is blue', 'en'), []);
  });
  it('are official pages, and say when nobody has checked them for a year', () => {
    for (const { url } of CURATED) assert.match(url, /^https:\/\/(medlineplus\.gov|www\.who\.int)\//);
    const [now] = toSources(CURATED, Date.parse('2027-01-01'));
    const [later] = toSources(CURATED, Date.parse('2028-06-01'));
    assert.deepEqual([now.mayBeOutdated, later.mayBeOutdated], [false, true]);
  });
});

describe('an unsafe answer from the AI', () => {
  let ai: FakeAi;
  let app: TestApp;
  before(async () => {
    ai = await startFakeAi();
    app = await startApp({ aiUrl: ai.url });
  });
  after(async () => {
    await app?.stop();
    await ai?.close();
  });

  it('loses its doses and conflicting medicines before the patient sees it', async () => {
    const { token } = await app.registerPatient();
    await app.request('PUT', '/api/patient/profile', { token, body: { allergies: ['Ibuprofen'] } });
    const medicine = {
      medicineType: 'tablet',
      strength: '650 mg',
      typicalDose: '2 tablets',
      reminderTimes: ['08:00'],
      frequencyPreset: 'once',
      foodTiming: 'after_food',
      purpose: 'For fever, 650 mg',
      precautions: '',
      consultDoctorNote: '',
      system: 'generic',
      otcOrRx: 'OTC',
    };
    ai.answer = {
      stage: 'analysis',
      reply: 'Take 650 mg paracetamol.',
      possibleConditions: [{ name: 'Viral fever', why: '', urgency: 'routine' }],
      clinicalManagement: ['Take 2 tablets daily'],
      recommendedSpecialist: '',
      suggestedMedicines: [
        { ...medicine, name: 'Paracetamol', genericName: 'Paracetamol' },
        { ...medicine, name: 'Brufen', genericName: 'Ibuprofen' },
      ],
    };
    const res = await app.request('POST', '/api/ai/assistant', {
      token,
      body: { message: 'mild fever', forceAnalysis: true },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(!/650|2 tablets/.test(JSON.stringify(res.body)));
    assert.deepEqual(
      res.body.suggestedMedicines.map((m: any) => [m.name, m.strength, m.typicalDose, m.reminderTimes]),
      [['Paracetamol', '', '', []]],
    );
    assert.ok(res.body.sources.some((s: any) => s.url.includes('medlineplus.gov')));
    assert.match(JSON.stringify(ai.requests.at(-1)), /48 to 72 hours/); // The checked facts were given to the AI
  });

  it('is completed when a section is missing, so that the screen does not crash', async () => {
    const { token } = await app.registerPatient();
    ai.answer = { stage: 'analysis', reply: 'Rest.', homeCare: { doList: null } };
    const { body } = await app.request('POST', '/api/ai/assistant', {
      token,
      body: { message: 'mild fever', forceAnalysis: true },
    });
    assert.deepEqual(body.homeCare, { doList: [], avoidList: [], hydrationAndRest: '', whenNotEnough: '' });
    assert.deepEqual([body.possibleConditions, body.warningSigns], [[], []]);
    ai.answer = { overview: 'Stable' };
    await app.request('POST', '/api/vitals', { token, body: { type: 'spo2', value: 98, unit: '%' } });
    const vitals = await app.request('POST', '/api/ai/vitals-analysis', { token, body: {} });
    assert.deepEqual([vitals.body.trends, vitals.body.urgentFlag], [[], undefined]);
  });

  it('does not pass on the AI service’s own error text', async () => {
    const { token } = await app.registerPatient();
    ai.answer = undefined;
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'mild fever' } });
    assert.equal(res.status, 500);
    assert.equal(res.body.error, 'Svayu AI could not answer this time. Please try again, or change your question or file. Your message is still here.');
  });
});
