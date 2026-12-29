import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type ChatItem, historyOf, requestBody, soundsUrgent, type Turn } from '../src/components/assistant/conversation.ts';
import { detailFields, NO_DETAILS, severityOf, SYMPTOMS } from '../src/components/assistant/details.ts';
import { readSpeechResults } from '../src/lib/speech.ts';
import { detectEmergencySymptom } from '../server/services/emergency.ts';

const KNEE = { ...NO_DETAILS, area: 'Knees / Legs', symptoms: ['swelling'], duration: '2-3d', score: 5 };
const typed = (part: Partial<Turn>): Turn => ({ mode: 'manual', words: '', details: null, attachment: null, ...part });
const said = (words: string): Turn => ({ mode: 'voice', words, details: null, attachment: null });

describe('what the assistant page sends', () => {
  it('needs nothing but words', () => {
    const body = JSON.parse(JSON.stringify(requestBody(typed({ words: 'I feel tired' }), [], 'en')));
    assert.deepEqual(body, { language: 'en', inputMode: 'manual', message: 'I feel tired', history: [], forceAnalysis: false });
  });

  it('needs no words when details were chosen', () => {
    const body = requestBody(typed({ details: KNEE }), [], 'en');
    assert.equal(body.message, 'Knee / Leg, Swelling, 2–3 days, 5/10');
    assert.deepEqual(detailFields(KNEE, 'en'), {
      bodyLocation: 'Knees / Legs', duration: '2–3 days', severity: 'moderate', severityScore: 5, associatedSymptoms: 'Swelling', age: undefined, riskFactors: '',
    });
  });

  it('never names a severity nobody chose', () => {
    assert.equal(severityOf(0), undefined);
    assert.deepEqual([1, 3, 4, 6, 7, 10].map(severityOf), ['mild', 'mild', 'moderate', 'moderate', 'severe', 'severe']);
  });

  it('keeps earlier choices out of spoken words', () => {
    const items: ChatItem[] = [
      { id: 1, role: 'user', topic: 0, text: 'Knee / Leg, Swelling', turn: typed({ details: KNEE }) },
      { id: 2, role: 'user', topic: 0, text: 'This one was not sent', failed: true, turn: typed({ words: 'This one was not sent' }) },
      { id: 3, role: 'user', topic: 1, text: 'Another problem', turn: typed({ words: 'Another problem' }) },
    ];
    const history = historyOf(items, 0, 'en', 'voice');
    assert.equal(history.length, 1);
    const sent = JSON.stringify(requestBody(said('I have a headache'), history, 'en'));
    assert.doesNotMatch(sent, /Knee|Swelling|not sent|Another|severity|bodyLocation/);
    assert.match(JSON.stringify(historyOf(items, 0, 'en', 'manual')), /Swelling/);
  });

  it('notices an emergency before a report is read', () => {
    assert.ok(soundsUrgent(typed({ words: 'I have chest pain' }), [], 'en'));
    assert.ok(soundsUrgent(typed({ details: { ...NO_DETAILS, area: 'Chest', score: 8 } }), [], 'en'));
    assert.ok(!soundsUrgent(typed({ words: 'What does this report say?' }), [], 'en'));
  });
});

describe('symptom choices', () => {
  for (const language of ['en', 'gu', 'hi'] as const) {
    it(`warn only for the two emergencies (${language})`, () => {
      const urgent = SYMPTOMS.filter((s) => detectEmergencySymptom(s.labels[language]).isEmergency).map((s) => s.id);
      assert.deepEqual(urgent, ['breathing', 'chest']);
      const others = SYMPTOMS.filter((s) => !urgent.includes(s.id)).map((s) => s.labels[language]).join(', ');
      assert.ok(!detectEmergencySymptom(`${others} ${others}`).isEmergency);
    });
  }
});

describe('live transcript', () => {
  const heard = (...parts: Array<[string, boolean]>) => parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }));

  it('keeps words that may still change apart', () => {
    assert.deepEqual(readSpeechResults(heard(['I have fever', true], [' since', false], ['mon', false])), { final: 'I have fever', interim: 'since mon' });
  });
  it('does not repeat a sentence that Android sends again and again', () => {
    assert.equal(readSpeechResults(heard(['I', true], ['I have', true], ['I have fever', true])).final, 'I have fever');
    assert.equal(readSpeechResults(heard(['I have fever', true], ['and cough', true])).final, 'I have fever and cough');
  });
});
