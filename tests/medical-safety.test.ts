import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { isUnsafePainkiller, matchesAllergy, withholdLikelihoods } from '../server/services/aiSafety.ts';
import { detectEmergencySymptom, readingAlert, recentAlert } from '../server/services/emergency.ts';
import { checkedStatus, compareWithRange } from '../server/services/labStatus.ts';
import type { VitalRecord } from '../server/types.ts';
import { startApp, startFakeAi, type FakeAi, type TestApp } from './helpers.ts';

describe('emergency signs without the AI', () => {
  for (const text of [
    'my son is choking', 'he stopped breathing', 'she drank pesticide', 'he swallowed acid', 'medicine overdose', 'snake bite on foot',
    'bitten by a snake', 'got an electric shock', 'severe burns on arm', 'his lips are turning blue', 'suddenly cannot see',
    'worst headache of my life', 'fever with stiff neck', 'hit his head and is vomiting', 'I am pregnant and bleeding',
    'dengue and nose bleeding', 'vomiting and cannot drink anything',
    'ઝેર પી લીધું', 'સાપ કરડ્યો છે', 'કરંટ લાગ્યો', 'ગંભીર રીતે દાઝી ગયા', 'શ્વાસ બંધ થઈ ગયો', 'હોઠ ભૂરા થઈ ગયા', 'અચાનક દેખાતું બંધ થયું',
    'તાવ અને ગરદન જકડાઈ ગઈ', 'માથામાં વાગ્યું અને ઊલટી થાય છે', 'ગર્ભવતી છું અને લોહી નીકળે છે', 'બોલી શકતા નથી',
    'ज़हर खा लिया', 'जहर पी लिया', 'सांप ने काट लिया', 'साँप ने काटा', 'करंट लग गया', 'बुरी तरह जल गया', 'सांस रुक गई', 'होंठ नीले पड़ गए',
    'अचानक दिखाई नहीं दे रहा', 'बुखार और गर्दन अकड़ गई', 'सिर में चोट लगी और उल्टी हो रही है', 'गर्भवती हूं और खून आ रहा है', 'बोल नहीं पा रहे',
    'saap ne kaata', 'zeher kha liya',
  ]) {
    it(`flags: ${text}`, () => assert.ok(detectEmergencySymptom(text).isEmergency));
  }
  for (const text of [
    'mild fever since yesterday', 'took folic acid today', 'acid reflux after dinner', 'food poisoning last week', 'burning in stomach',
    'neck pain', 'pregnant and feeling tired', 'I hit my knee', 'ગર્ભવતી છું, લોહીની તપાસ કરાવવી છે', 'તાવ અને શરદી', 'पेट में गंभीर जलन', 'बुखार और खांसी',
  ]) {
    it(`does not flag: ${text}`, () => assert.ok(!detectEmergencySymptom(text).isEmergency));
  }
  it('joins signs from different messages', () => {
    assert.ok(detectEmergencySymptom('my neck is stiff', 'high fever since morning').isEmergency);
    assert.ok(!detectEmergencySymptom('thank you', 'I had chest pain').isEmergency);
  });
});

describe('dangerous readings', () => {
  const level = (type: VitalRecord['type'], value: number, unit = '', valueSecondary?: number) =>
    readingAlert({ type, value, unit, valueSecondary })?.level ?? null;
  it('are recognised at the limits of the sources', () => {
    assert.deepEqual([level('blood_pressure', 180, 'mmHg', 90), level('blood_pressure', 150, 'mmHg', 120), level('blood_pressure', 179, 'mmHg', 119)], ['emergency', 'emergency', null]);
    assert.deepEqual([88, 89, 92, 93].map((v) => level('spo2', v, '%')), ['emergency', 'doctor', 'doctor', null]);
    assert.deepEqual([53, 54, 69, 70].map((v) => level('blood_glucose', v, 'mg/dL')), ['emergency', 'doctor', 'doctor', null]);
    assert.deepEqual([2.9, 3.5, 5].map((v) => level('blood_glucose', v, 'mmol/L')), ['emergency', 'doctor', null]);
  });
  it('count only while they are the newest and less than a day old', () => {
    const now = Date.parse('2027-01-02T12:00:00Z');
    const at = (value: number, measuredAt: string) => ({ type: 'spo2', value, unit: '%', measuredAt }) as VitalRecord;
    assert.equal(recentAlert([at(85, '2027-01-02T10:00:00Z')], now)?.level, 'emergency');
    assert.equal(recentAlert([at(97, '2027-01-02T11:00:00Z'), at(85, '2027-01-02T10:00:00Z')], now), null);
    assert.equal(recentAlert([at(85, '2027-01-01T10:00:00Z')], now), null);
  });
});

describe('laboratory values', () => {
  it('are compared with the printed range', () => {
    const cases: Array<[string, string, string | null]> = [
      ['11.2', '12-16', 'low'], ['118', '70 - 100', 'high'], ['12', '12.0–16.0', 'normal'], ['210', '< 200', 'high'], ['38', '>40', 'low'],
      ['5.6', 'up to 5.7', 'normal'], ['1,20,000', '1,50,000 - 4,50,000', 'low'], ['250000', '1.5 - 4.5', null],
      ['13', 'M: 13-17, F: 12-15', null], ['Negative', 'Negative', null], ['120/80', '90-140', null], ['7.1', '4.0-11.0 x10^3/uL', 'normal'],
    ];
    for (const [result, range, expected] of cases) assert.equal(compareWithRange(result, range), expected, `${result} in ${range}`);
  });
  it('correct the AI, and claim nothing without a range', () => {
    assert.equal(checkedStatus({ result: '11.2', referenceRange: '12-16', status: 'normal' }), 'low');
    assert.equal(checkedStatus({ result: '250', referenceRange: '', status: 'high' }), 'unknown');
    assert.equal(checkedStatus({ result: '13', referenceRange: 'M: 13-17, F: 12-15', status: 'normal' }), 'normal');
  });
});

describe('what the AI may not say', () => {
  it('loses made-up probabilities but keeps measurements', () => {
    for (const text of ['There is an 80% chance of dengue.', 'Likely dengue (70-80%).', 'ડેન્ગ્યુની શક્યતા 80% છે.', 'डेंगू की संभावना 80 प्रतिशत है।', 'शक्यता नहीं, संभावना ८०%']) {
      assert.doesNotMatch(withholdLikelihoods(text, 'en'), /80|70|८०/, text);
    }
    for (const text of ['SpO2 is 95% and is likely fine.', 'Your HbA1c of 6% is possibly high.', 'Lose 5% of your weight.']) {
      assert.equal(withholdLikelihoods(text, 'en'), text);
    }
  });
  it('cannot suggest a relative of a medicine the patient is allergic to', () => {
    for (const [medicine, allergy] of [['Amoxicillin', 'Penicillin'], ['Cefixime', 'penicillin'], ['Augmentin', 'પેનિસિલિન'], ['Diclofenac', 'Aspirin'], ['Brufen', 'NSAIDs'], ['Co-trimoxazole', 'Sulfa drugs'], ['Crocin', 'Paracetamol'], ['Amoxicillin', 'पेनिसिलिन']]) {
      assert.ok(matchesAllergy([medicine], [allergy]), `${medicine} / ${allergy}`);
    }
    assert.ok(!matchesAllergy(['Paracetamol'], ['Penicillin', 'Aspirin', 'Dust']));
  });
  it('cannot suggest ibuprofen or aspirin in dengue or pregnancy', () => {
    assert.ok(isUnsafePainkiller(['Ibuprofen'], 'Dengue fever'));
    assert.ok(isUnsafePainkiller(['Disprin'], 'गर्भवती'));
    assert.ok(!isUnsafePainkiller(['Paracetamol'], 'dengue'));
    assert.ok(!isUnsafePainkiller(['Ibuprofen'], 'knee pain'));
  });
});

describe('AI workflows', () => {
  let ai: FakeAi;
  let app: TestApp;
  let token: string;
  const post = (route: string, body: unknown) => app.request('POST', route, { token, body });
  const sent = () => JSON.stringify(ai.requests.at(-1));
  before(async () => {
    ai = await startFakeAi();
    app = await startApp({ aiUrl: ai.url });
    ({ token } = await app.registerPatient());
  });
  after(async () => {
    await app?.stop();
    await ai?.close();
  });
  const medicine = (name: string) => ({ name, genericName: name, medicineType: 'tablet', frequencyPreset: 'once', foodTiming: 'after_food', system: 'generic', otcOrRx: 'OTC' });

  it('symptom assessment says what fits, what is missing and when to go, with sources', async () => {
    ai.answer = {
      stage: 'analysis',
      reply: 'It may be dengue.',
      possibleConditions: [{ name: 'Dengue', why: '90% likely', supportingSymptoms: ['fever'], urgency: 'urgent', probability: 0.9 }],
      missingInformation: ['Any rash?'],
      riskIndicators: ['Mosquito season'],
      nextSteps: ['Blood test'],
      consultation: { when: 'routine', reason: 'To check for dengue' },
      uncertainty: 'No examination was done.',
      disclaimer: 'You definitely have dengue.',
      suggestedMedicines: [medicine('Ibuprofen'), medicine('Paracetamol')],
    };
    const { status, body } = await post('/api/ai/assistant', { message: 'fever and body ache', age: 51, riskFactors: 'smoker', forceAnalysis: true });
    assert.equal(status, 200, JSON.stringify(body));
    const [condition] = body.possibleConditions;
    assert.deepEqual([condition.libraryId, condition.supportingSymptoms, condition.probability], ['dengue', ['fever'], undefined]);
    assert.doesNotMatch(JSON.stringify(body), /90%|0\.9|definitely/);
    assert.equal(body.consultation.when, 'today'); // An urgent condition is not left for a routine visit
    assert.deepEqual(body.suggestedMedicines.map((m: any) => m.name), ['Paracetamol']);
    assert.ok(body.missingInformation.some((m: string) => /How long/.test(m)) && body.missingInformation.includes('Any rash?'));
    assert.ok(!body.missingInformation.includes('Your age'));
    assert.match(body.disclaimer, /not a diagnosis/);
    assert.ok(body.sources.some((s: any) => s.publisher === 'World Health Organization' && s.publishedOn && s.checkedOn));
    assert.match(sent(), /51/);
    assert.match(sent(), /smoker/);
  });

  it('never uses the age and sex a new profile starts with', async () => {
    ai.answer = { stage: 'analysis', reply: 'ok', possibleConditions: [] };
    const { body } = await post('/api/ai/assistant', { message: 'knee pain', language: 'gu', forceAnalysis: true });
    assert.match(sent(), /age\\*":\\*"not given/);
    assert.ok(body.missingInformation.includes('તમારી ઉંમર'));
    assert.equal(body.consultation.when, 'this_week'); // The AI left it out, so not "routine"
    assert.match(body.disclaimer, /નિદાન/);
  });

  it('treats severe trouble in the chest as an emergency without the AI', async () => {
    const calls = ai.requests.length;
    const { body } = await post('/api/ai/assistant', { message: 'બહુ દુખે છે', language: 'gu', bodyLocation: 'Chest', severity: 'severe' });
    assert.deepEqual([body.stage, body.consultation.when, ai.requests.length], ['emergency', 'now', calls]);
    assert.match(body.homeCare.doList[0], /108/);
    assert.match(body.homeCare.doList[0], /[\u0A80-\u0AFF]/);
  });

  it('reports get their high and low from the printed range, and explain the tests', async () => {
    ai.answer = {
      reportType: 'CBC', title: 'CBC', labName: 'Lab', reportDate: '2026-12-01',
      extractedFacts: [
        { testName: 'Hemoglobin', result: '10.1', numericValue: 10.1, unit: 'g/dL', referenceRange: '12-16', status: 'normal', explanation: '95% probability of anaemia.' },
        { testName: 'Glucose', result: '300', numericValue: 300, unit: 'mg/dL', referenceRange: '', status: 'high', explanation: '' },
      ],
      aiExplanation: 'Take 100 mg iron.', comparisonNote: '', doctorQuestions: ['Do I need an iron test?'],
    };
    const { status, body } = await post('/api/ai/report-analyze', { reportType: 'CBC (Blood Count)', textContent: 'Hemoglobin 10.1' });
    assert.equal(status, 201, JSON.stringify(body));
    assert.deepEqual(body.report.extractedFacts.map((f: any) => f.status), ['low', 'unknown']);
    assert.doesNotMatch(JSON.stringify(body), /100 mg|95%/);
    assert.match(sent(), /does not always mean an illness/);
    const about = await app.request('GET', `/api/reports/${body.report.id}/knowledge?language=hi`, { token });
    assert.deepEqual(about.body.panels.map((p: any) => p.id), ['cbc', 'glucose']);
    const other = await app.registerPatient();
    assert.equal((await app.request('GET', `/api/reports/${body.report.id}/knowledge`, { token: other.token })).status, 404);
  });

  it('medicine information warns about an allergy, gives no dose and adds the checked label', async () => {
    const { token: allergic } = await app.registerPatient();
    await app.request('PUT', '/api/patient/profile', { token: allergic, body: { allergies: ['Penicillin'] } });
    ai.answer = { name: 'Amoxicillin', genericName: 'Amoxicillin', system: 'generic', evidenceLevel: 'evidence_supported', howToTake: 'Take 500 mg with food', storage: 'Cool place', brandNames: 'Amoxil' };
    const { body } = await app.request('POST', '/api/ai/medicine-info', { token: allergic, body: { query: 'amoxicillin', language: 'hi' } });
    assert.equal(body.allergyWarning, true);
    assert.doesNotMatch(JSON.stringify(body), /500/);
    assert.equal(body.checked.name, 'एमोक्सिसिलिन');
    assert.match(body.sources[0].url, /dailymed/);
    assert.match(sent(), /cephalosporin/);
  });

  it('a dangerous reading is answered at once, and also when the AI fails or disagrees', async () => {
    const saved = await post('/api/vitals', { type: 'blood_pressure', value: 190, valueSecondary: 100, unit: 'mmHg' });
    assert.equal(saved.status, 201);
    assert.equal(saved.body.alert.level, 'emergency');
    assert.match(saved.body.alert.message.hi, /108/);
    ai.answer = { overview: 'All good', urgentFlag: false };
    assert.equal((await post('/api/ai/vitals-analysis', {})).body.urgentFlag, true);
    ai.answer = undefined;
    const failed = await post('/api/ai/vitals-analysis', { language: 'gu' });
    assert.deepEqual([failed.status, failed.body.urgentFlag], [200, true]);
    assert.match(failed.body.overview, /108/);
    assert.equal((await post('/api/vitals', { type: 'heart_rate', value: 72, unit: 'bpm' })).body.alert, null);
  });

  it('the library needs a sign-in and answers in the chosen language', async () => {
    assert.equal((await app.request('GET', '/api/knowledge')).status, 401);
    const list = await app.request('GET', '/api/knowledge?language=gu', { token });
    assert.deepEqual([list.body.diseases.length, list.body.medicines.length], [9, 8]);
    const page = await app.request('GET', '/api/knowledge/diseases/malaria?language=hi', { token });
    assert.equal(page.body.name, 'मलेरिया');
    assert.equal(page.body.review, null);
    assert.ok(page.body.sources[0].checkedOn);
    for (const path of ['diseases/unknown', 'medicines/dengue']) {
      assert.equal((await app.request('GET', `/api/knowledge/${path}`, { token })).status, 404);
    }
  });
});
