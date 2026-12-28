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
    assert.match(res.body.error, /not configured/);
  });
});
