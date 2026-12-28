import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectEmergencySymptom } from '../server/ai.ts';

const DETECTED = [
  'I have severe chest pain since morning',
  'CHEST TIGHTNESS',
  "I can't breathe",
  'shortness of breath',
  'I think it is a stroke',
  'slurred speech',
  'My father is unconscious',
  'heavy bleeding from a cut',
  'throat swelling after eating peanuts',
  'She had a seizure',
  'heart attack',
  'I feel suicidal',
  // Gujarati
  'મને છાતીમાં દુખાવો થાય છે',
  'છાતીમાં તીવ્ર દુખાવો',
  'શ્વાસ લેવામાં તકલીફ',
  'દાદા બેભાન થઈ ગયા',
  'ખૂબ લોહી નીકળે છે',
  'આંચકી આવી',
  // Hindi
  'सीने में दर्द हो रहा है',
  'सीने में तेज दर्द',
  'सांस लेने में तकलीफ',
  'पिताजी बेहोश हो गए',
  'ज्यादा खून बह रहा है',
  'गले में सूजन',
  // Everyday wording and spelling variants
  'I can\u2019t breathe', // curly apostrophe, which phone keyboards insert
  'I cannot breathe',
  'trouble breathing',
  'pain in my chest',
  'my father passed out',
  'vomiting blood',
  'I want to kill myself',
  'weakness on one side of the body',
  'છાતીમાં દુખે છે',
  'હાર્ટ એટેક',
  'सीने में बहुत दर्द',
  'छाती में दर्द',
  'साँस लेने में तकलीफ',
  'दिल का दौरा',
  "I couldn't breathe last night",
  'difficulty in breathing',
  'my chest really hurts',
  'pressure across my chest',
  'his face is drooping',
  'numbness down one side',
  'coughing up blood',
  'I want to end my life',
  'છાતી માં દુખાવો',
  'શ્વાસ ચઢે છે',
  'લોહીની ઊલટી',
  'આત્મહત્યાના વિચાર આવે છે',
  'सांस फूल रही है',
  'हार्ट अटैक',
  'खून की उल्टी',
  'आत्महत्या के विचार',
  'chhati ma dukhavo',
  'seene mein bahut dard',
  'saans nahi aa rahi',
  'pitaji behosh ho gaye',
];

const NOT_EMERGENCY = [
  '',
  'mild headache since yesterday',
  'runny nose and sneezing',
  'knee pain after walking',
  'માથામાં હળવો દુખાવો',
  'हल्का सिरदर्द',
  'my shoes are too tight and my foot hurts',
  'sore throat and cough',
  'blood test report attached',
  'chest cold with a mild cough',
  'pain in my lower back',
  'I vomited once after lunch',
  'weakness after fever',
  'પેટમાં દુખાવો',
  'મને ઉલટી થાય છે',
  'पेट में दर्द',
  'पीठ में दर्द है',
  'pet ma dukhavo',
  'pet mein dard',
];

describe('emergency check', () => {
  for (const text of DETECTED) {
    it(`flags: ${text}`, () => {
      assert.deepEqual(detectEmergencySymptom(text), { isEmergency: true, reason: text });
    });
  }

  for (const text of NOT_EMERGENCY) {
    it(`does not flag: ${text || '(empty text)'}`, () => {
      assert.deepEqual(detectEmergencySymptom(text), { isEmergency: false, reason: '' });
    });
  }
});
