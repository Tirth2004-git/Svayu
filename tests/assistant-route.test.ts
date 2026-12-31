import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startApp, startFakeAi, type FakeAi, type TestApp } from './helpers.ts';

const FOLLOW_UP = {
  stage: 'followup',
  reply: 'How long have you had the headache?',
  followUpQuestions: ['How long?'],
  possibleConditions: [],
  recommendedSpecialist: '',
};

describe('symptom assistant with an AI service', () => {
  let ai: FakeAi;
  let app: TestApp;
  let token: string;

  before(async () => {
    ai = await startFakeAi();
    app = await startApp({ aiUrl: ai.url });
    ({ token } = await app.registerPatient());
  });
  after(async () => {
    await app?.stop();
    await ai?.close();
  });
  beforeEach(() => {
    ai.requests.length = 0;
    ai.answer = FOLLOW_UP;
  });

  for (const [language, message] of [
    ['en', 'I have chest pain'],
    ['gu', 'છાતીમાં દુખાવો'],
    ['hi', 'सीने में दर्द'],
  ]) {
    it(`answers an emergency (${language}) without calling the AI`, async () => {
      const res = await app.request('POST', '/api/ai/assistant', { token, body: { language, message } });
      assert.equal(res.status, 200);
      assert.equal(res.body.stage, 'emergency');
      assert.match(res.body.reply, /108/);
      assert.match(res.body.reply, /112/);
      assert.deepEqual(res.body.suggestedMedicines, []);
      assert.equal(ai.requests.length, 0);
    });
  }

  it('also checks the associated symptoms', async () => {
    const res = await app.request('POST', '/api/ai/assistant', {
      token,
      body: { message: 'I feel unwell', associatedSymptoms: 'shortness of breath' },
    });
    assert.equal(res.body.stage, 'emergency');
    assert.equal(ai.requests.length, 0);
  });

  it('sends an ordinary symptom to the AI once', async () => {
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'mild headache' } });
    assert.equal(res.status, 200);
    assert.equal(res.body.stage, 'followup');
    assert.equal(res.body.reply, FOLLOW_UP.reply);
    assert.equal(ai.requests.length, 1);
    assert.match(ai.requests[0].model ?? '', /^gemini-/);
  });

  it('removes medicine suggestions from a follow-up answer', async () => {
    ai.answer = { ...FOLLOW_UP, suggestedMedicines: [{ name: 'Paracetamol' }] };
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'mild headache' } });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.suggestedMedicines, []);
  });

  const context = () => {
    const { input } = ai.requests[0] as { input: Array<{ type: string; text?: string }> };
    return { all: JSON.stringify(ai.requests[0]), blocks: input, ...JSON.parse(input.find((b) => b.type === 'text')!.text!) };
  };
  const FORM = {
    bodyLocation: 'Knees / Legs', duration: '2 days', severity: 'severe', associatedSymptoms: 'swelling', age: 61, riskFactors: 'smoker',
    imageBase64: 'iVBORw0KGgo=', mimeType: 'image/png',
  };

  it('uses only what was said for a spoken request, even when form fields are sent along', async () => {
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { ...FORM, inputMode: 'voice', message: 'I have a headache' } });
    assert.equal(res.status, 200);
    const sent = context();
    assert.equal(sent.latestMessage, 'I have a headache');
    assert.deepEqual(sent.conversationHistory, []);
    for (const field of ['bodyLocation', 'duration', 'severity', 'associatedSymptoms', 'riskFactors']) assert.ok(!(field in sent.patientContext), field);
    assert.equal(sent.patientContext.age, 'not given');
    assert.doesNotMatch(sent.all, /Knees|2 days|swelling|smoker|iVBORw0/);
    assert.deepEqual(sent.blocks.map((b: { type: string }) => b.type), ['text']);
  });

  it('does not raise an emergency from a form choice when the patient spoke of something else', async () => {
    const chest = { bodyLocation: 'Chest', severity: 'severe' };
    const spoken = await app.request('POST', '/api/ai/assistant', { token, body: { ...chest, inputMode: 'voice', message: 'I have stomach pain' } });
    assert.equal(spoken.body.stage, 'followup');
    assert.doesNotMatch(context().all, /Chest/);
    ai.requests.length = 0;
    const typed = await app.request('POST', '/api/ai/assistant', { token, body: { ...chest, inputMode: 'manual', message: 'It hurts' } });
    assert.equal(typed.body.stage, 'emergency');
    const said = await app.request('POST', '/api/ai/assistant', { token, body: { inputMode: 'voice', message: 'I have chest pain' } });
    assert.equal(said.body.stage, 'emergency'); // Said aloud, it still counts at once
    assert.equal(ai.requests.length, 0);
  });

  it('uses every form field for a typed request', async () => {
    for (const inputMode of ['manual', undefined]) {
      ai.requests.length = 0;
      await app.request('POST', '/api/ai/assistant', { token, body: { ...FORM, inputMode, message: 'It hurts when I walk' } });
      const { patientContext, latestMessage, blocks } = context();
      assert.equal(latestMessage, 'It hurts when I walk');
      assert.deepEqual(
        [patientContext.bodyLocation, patientContext.duration, patientContext.severity, patientContext.associatedSymptoms, patientContext.age, patientContext.riskFactors],
        ['Knees / Legs', '2 days', 'severe', 'swelling', 61, 'smoker'],
      );
      assert.equal(blocks.length, 2); // With the photo
    }
  });

  it('saves a spoken symptom without a body part or severity nobody gave', async () => {
    ai.answer = { ...FOLLOW_UP, stage: 'analysis', followUpQuestions: [] };
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { ...FORM, inputMode: 'voice', message: 'I have a headache since morning', forceAnalysis: true } });
    assert.equal(res.body.stage, 'analysis');
    assert.ok(!res.body.missingInformation.includes('How long you have had this'));
    const { symptomHistory, timelineEvents } = (await app.request('GET', '/api/patient/dashboard', { token })).body;
    assert.equal(symptomHistory[0].symptoms, 'I have a headache since morning');
    assert.deepEqual([symptomHistory[0].bodyLocation, symptomHistory[0].severity, symptomHistory[0].duration], ['', undefined, '']);
    assert.equal(timelineEvents[0].title, 'I have a headache since morning');
  });

  it('tells the AI that something was not given, instead of guessing it', async () => {
    ai.answer = { ...FOLLOW_UP, stage: 'analysis', followUpQuestions: [] };
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'I feel tired' } });
    const { patientContext } = context();
    for (const field of ['bodyLocation', 'duration', 'severity', 'associatedSymptoms', 'riskFactors']) assert.equal(patientContext[field], 'not given', field);
    assert.ok(!('severityOutOf10' in patientContext));
    const { symptomHistory } = (await app.request('GET', '/api/patient/dashboard', { token })).body;
    assert.equal(symptomHistory[0].id, res.body.recordId);
    assert.deepEqual([symptomHistory[0].bodyLocation, symptomHistory[0].severity], ['', undefined]);
  });

  it('passes on the number chosen for the severity', async () => {
    await app.request('POST', '/api/ai/assistant', { token, body: { message: 'My knee hurts', severity: 'moderate', severityScore: 5 } });
    assert.equal(context().patientContext.severityOutOf10, 5);
    for (const severityScore of [0, 11, 2.5]) {
      const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'My knee hurts', severityScore } });
      assert.equal(res.status, 400);
    }
  });

  it('saves what the patient described, not the button they pressed', async () => {
    ai.answer = { ...FOLLOW_UP, stage: 'analysis', followUpQuestions: [] };
    const history = [{ role: 'user', text: 'My knee hurts' }, { role: 'assistant', text: 'Since when?' }];
    const saved = async () => (await app.request('GET', '/api/patient/dashboard', { token })).body.symptomHistory[0].symptoms;
    await app.request('POST', '/api/ai/assistant', { token, body: { message: 'Show Possible Guidance', forceAnalysis: true, history } });
    assert.equal(await saved(), 'My knee hurts');
    await app.request('POST', '/api/ai/assistant', { token, body: { message: 'Since Monday', history } });
    assert.equal(await saved(), 'My knee hurts · Since Monday');
  });

  it('keeps whether an answer was helpful, for the patient who got it only', async () => {
    const asked = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'mild headache' } });
    assert.equal(asked.body.recordId, undefined); // Questions are not a saved consultation
    ai.answer = { ...FOLLOW_UP, stage: 'analysis', followUpQuestions: [] };
    const { recordId } = (await app.request('POST', '/api/ai/assistant', { token, body: { message: 'mild headache' } })).body;
    const path = `/api/patient/symptoms/${recordId}/feedback`;
    const saved = async () => (await app.request('GET', '/api/patient/dashboard', { token })).body.symptomHistory.find((s: { id: string }) => s.id === recordId).helpful;
    assert.equal((await app.request('PUT', path, { token, body: { helpful: false } })).status, 200);
    assert.equal(await saved(), false);
    const stranger = await app.registerPatient();
    assert.equal((await app.request('PUT', path, { token: stranger.token, body: { helpful: true } })).status, 404);
    assert.equal((await app.request('PUT', path, { body: { helpful: true } })).status, 401);
    assert.equal((await app.request('PUT', path, { token, body: { helpful: 'yes' } })).status, 400);
    assert.equal(await saved(), false);
    await app.request('PUT', path, { token, body: { helpful: null } });
    assert.equal(await saved(), undefined);
  });

  it('rejects silence', async () => {
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { ...FORM, inputMode: 'voice', message: '   ' } });
    assert.equal(res.status, 400);
    assert.equal(ai.requests.length, 0);
  });

  it('rejects an empty message', async () => {
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: '' } });
    assert.equal(res.status, 400);
    assert.equal(ai.requests.length, 0);
  });
});

describe('symptom assistant without an AI key', () => {
  let app: TestApp;
  let token: string;

  before(async () => {
    app = await startApp();
    ({ token } = await app.registerPatient());
  });
  after(() => app?.stop());

  it('still answers an emergency', async () => {
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'heart attack' } });
    assert.equal(res.status, 200);
    assert.equal(res.body.stage, 'emergency');
  });

  it('says the AI is not configured for an ordinary symptom', async () => {
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'mild headache' } });
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 'AI_NOT_CONFIGURED');
    assert.match(res.body.error, /switched off/);
  });
});
