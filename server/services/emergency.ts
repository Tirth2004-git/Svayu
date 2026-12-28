import type { KnowledgeSource } from '../knowledge/types.ts';
import type { Text } from '../knowledge/library/types.ts';
import type { VitalRecord } from '../types.ts';

// These rules decide without the AI, so an emergency is recognised even when the AI is wrong, slow or
// switched off. They prefer a needless warning: "no chest pain" also triggers one.
// The signs come from MedlinePlus, "When to use the emergency room - adult" and "Poisoning first aid",
// and from the WHO and NIH pages in knowledge/library. Snake bite and bleeding in pregnancy were added
// for safety without such a page. A doctor has not reviewed the list yet.
const PATTERNS = [
  /severe chest pain/i,
  /chest pain/i,
  /chest tightness/i,
  /crushing chest/i,
  /difficulty breathing/i,
  /can'?t breathe/i,
  /shortness of breath/i,
  /stroke/i,
  /face droop/i,
  /slurred speech/i,
  /one[- ]side weakness/i,
  /unconscious/i,
  /fainted/i,
  /not waking/i,
  /severe bleeding/i,
  /heavy bleeding/i,
  /anaphylaxis/i,
  /throat swelling/i,
  /severe allergic/i,
  /seizure/i,
  /heart attack/i,
  /suicid/i,
  /chest\s+(?:(?:is|has|was|feels?|really|very|badly|so)\s+){0,3}(?:hurt|pain|ach|tight|heavy|pressure)/i,
  /(?:pain|pressure|tightness|heaviness)\s+(?:in|on|across)\s+(?:\w+\s+){0,3}chest/i,
  /(?:can'?t|cannot|can not|couldn'?t|could not|unable to|hard to|struggling to|not able to)\s+(?:\w+\s+)?breathe/i,
  /(?:trouble|difficulty|problem)\s+(?:in\s+|with\s+)?breathing/i,
  /breathless/i,
  /(?:face|mouth)\s+(?:is\s+)?droop/i,
  /facial droop/i,
  /one[- ]sided weakness/i,
  /(?:weak|weakness|numb|numbness|paraly[sz]ed)\s+(?:on|in|down)\s+(?:\w+\s+)?one side/i,
  /one side of (?:\w+\s+)?(?:body|face)\s+(?:is\s+|feels\s+)?(?:weak|numb|paraly[sz]ed)/i,
  /pass(?:ed|ing) out/i,
  /fainting/i,
  /(?:vomit(?:ing|ed)?|throwing up|cough(?:ing|ed)?(?: up)?)\s+(?:\w+\s+)?blood/i,
  /swollen throat/i,
  /throat\s+(?:is\s+)?(?:swollen|closing)/i,
  /kill(?:ing)? myself/i,
  /end(?:ing)? my life/i,
  /want to die/i,
  // Gujarati
  /છાતીમાં\s*(તીવ્ર\s*)?દુખાવો/,
  /શ્વાસ\s*(લેવામાં\s*)?(તકલીફ|નથી)/,
  /બેભાન/,
  /લકવો/,
  /વધારે\s*લોહી/,
  /ખૂબ\s*લોહી/,
  /ગળું\s*સૂજ/,
  /આંચકી/,
  /છાતી\s*માં\s*(?:\S+\s+){0,3}(?:દુખ|દુઃખ|દર્દ)/,
  /શ્વાસ\s*(?:ચઢ|ચડ|રૂંધ)/,
  /શ્વાસ\s*(?:\S+\s+)?(?:નથી|તકલીફ)/,
  /હાર્ટ\s*(?:એટેક|અટેક)/,
  /લોહીની\s*(?:ઊલટી|ઉલટી)/,
  /(?:ઊલટી|ઉલટી)\s*માં\s*લોહી/,
  /આત્મહત્યા|આપઘાત/,
  // Hindi
  /सीने में\s*(तेज\s*)?दर्द/,
  /सांस\s*(लेने में\s*)?(तकलीफ|नहीं|कठिनाई)/,
  /बेहोश/,
  /लकवा/,
  /ज्यादा खून/,
  /तेज रक्तस्राव/,
  /गले में सूजन/,
  /दौरा पड़/,
  /(?:सीने|छाती)\s*में\s*(?:\S+\s+){0,3}दर्द/,
  /सांस\s*(?:\S+\s+)?(?:फूल|नहीं|तकलीफ|दिक्कत)/,
  /दिल का दौरा/,
  /हार्ट\s*(?:अटैक|एटैक)/,
  /खून की उल्टी/,
  /उल्टी में खून/,
  /आत्महत्या/,
  // Gujarati and Hindi typed in English letters
  /ch+h?ati\s*(?:ma|me|mein|main)\s+(?:\w+\s+){0,3}(?:dukh|dard)/i,
  /se+ne\s*(?:me|mein|main)\s+(?:\w+\s+){0,3}dard/i,
  /sa+ns\s+(?:\w+\s+){0,2}(?:nahi|taklif|takleef|dikkat|phool)/i,
  /(?:shwas|swas)\s+(?:\w+\s+){0,2}(?:nathi|taklif|takleef)/i,
  /\bbe+hosh|\bbebhan/i,
  /chok(?:ing|ed)\b/i,
  /(?:not|stopped)\s+breathing/i,
  /(?:swallow(?:ed)?|drank|drunk|ate|took|taken)\s+(?:\w+\s+){0,3}(?:poison|pesticide|insecticide|phenyl|bleach|kerosene)/i,
  /(?:drank|drunk|swallow(?:ed)?)\s+(?:some\s+|the\s+|toilet\s+){0,2}acid\b(?!\s+(?:reflux|tablet|medicine))/i,
  /(?<!food )poison(?:ing|ed)/i,
  /overdos/i,
  /(?:snake|scorpion)\s*(?:has\s+)?(?:bit|bite|bitten|sting|stung)|bitten by a (?:\w+\s+)?snake/i,
  /electric(?:al)? shock|electrocut|struck by lightning/i,
  /(?:severe|serious|deep|large)\s+burns?\b/i,
  /(?:blue|bluish)\s+(?:lips|face)|(?:lips|face)\s+(?:\w+\s+){0,3}(?:blue|bluish)/i,
  /sudden(?:ly)?\s+(?:\w+\s+){0,4}(?:blind|vision loss|loss of vision|confus|can'?t (?:see|speak|walk|move)|cannot (?:see|speak|walk|move))/i,
  /(?:can'?t|cannot|unable to)\s+(?:speak|talk)\b/i,
  /worst headache|sudden(?:ly)?\s+(?:\w+\s+){0,3}headache/i,
  /(?:hurt|harm)(?:ing)?\s+myself/i,
  // Gujarati
  /ઝેર|ઓવરડોઝ|વધુ\s*પડતી\s*(?:દવા|ગોળી)/,
  /(?:સાપ|વીંછી)\s*(?:\S+\s+){0,2}(?:કરડ|ડંખ)/,
  /કરંટ\s*લાગ|વીજળીનો\s*(?:આંચકો|શોક|કરંટ)/,
  /ગંભીર\s*(?:રીતે\s*)?દાઝ/,
  /શ્વાસ\s*(?:\S+\s+)?(?:બંધ|અટક)/,
  /ગળામાં\s*(?:\S+\s+){0,2}(?:ફસા|અટવા)/,
  /હોઠ\s*(?:\S+\s+){0,2}(?:ભૂરા|વાદળી)/,
  /બોલી\s*(?:\S+\s+)?શક\S*\s*નથી/,
  /અચાનક\s*(?:\S+\s+){0,4}(?:દેખાતું\s*નથી|દેખાતું\s*બંધ|મૂંઝવણ|માથાનો\s*(?:\S+\s+)?દુખાવો)/,
  /મોં\s*(?:\S+\s+)?વાંકું|એક\s*બાજુ\s*(?:\S+\s+){0,2}(?:નબળ|સુન્ન)/,
  /મરી\s*જવું\s*છે/,
  // Hindi
  /जहर|ओवरडोज|ज्यादा\s*(?:दवा|गोली|गोलियां)\s*(?:खा|ले)/,
  /(?:सांप|बिच्छू)\s*(?:\S+\s+){0,2}(?:काट|डस|डंक)/,
  /करंट\s*लग|बिजली\s*का\s*(?:झटका|करंट)/,
  /(?:गंभीर\s*(?:रूप\s*से\s*)?|बुरी\s*तरह\s*(?:से\s*)?)जल(?!न)/,
  /सांस\s*(?:\S+\s+)?(?:रुक|बंद)/,
  /गले\s*में\s*(?:\S+\s+){0,2}(?:फंस|अटक)/,
  /होंठ\s*(?:\S+\s+){0,2}नील|नीले\s*होंठ/,
  /बोल\s*नहीं\s*पा/,
  /अचानक\s*(?:\S+\s+){0,4}(?:दिखाई\s*नहीं|दिखना\s*बंद|भ्रम|सिर\s*दर्द|सिरदर्द)/,
  /मुंह\s*(?:\S+\s+)?टेढ|एक\s*तरफ\s*(?:\S+\s+){0,3}(?:कमज|सुन्न)/,
  /बहुत\s*खून/,
  /मरना\s*चाहत|मर\s*जाना\s*चाहत/,
  // Gujarati and Hindi typed in English letters
  /\bz(?:a|e)he?r\b|\bjaher\b/i,
  /\bsa+n?p\s+(?:ne\s+)?(?:ka+t|kat|das|kard)/i,
  /current\s+lag/i,
].map((pattern) => new RegExp(simplify(pattern.source), pattern.flags));

/** Signs that are only an emergency together. */
const TOGETHER = (
  [
    [
      /head injury|(?:hit|hurt|banged|fell on)\s+(?:my|his|her|the|their)\s+head|માથામાં\s*(?:\S+\s+)?(?:ઈજા|ઇજા|વાગ)|सिर\s*(?:में|पर)\s*(?:\S+\s+)?चोट/i,
      /faint|confus|vomit|drows|sleepy|ઊલટી|ઉલટી|મૂંઝ|સુસ્ત|ઘેન|उल्टी|भ्रम|सुस्त|चक्कर/i,
    ],
    [/fever|તાવ|बुखार/i, /stiff\s*neck|neck\s+(?:is\s+|feels\s+)?stiff|(?:ગરદન|ડોક)\s*(?:\S+\s+)?(?:જકડ|અક્કડ)|गर्दन\s*(?:\S+\s+)?(?:अकड|जकड)/i],
    [
      /pregnan|ગર્ભવતી|ગર્ભાવસ્થા|પ્રેગ્નન્ટ|गर्भवती|गर्भावस्था|प्रेग्नेंट/i,
      /bleeding|લોહી\s*(?:\S+\s+)?(?:નીકળ|વહ|પડ)|બ્લીડિંગ|खून\s*(?:\S+\s+)?(?:बह|आ|निकल|गिर)|ब्लीडिंग/i,
    ],
    [
      /dengue|ડેન્ગ્યુ|डेंगू/i,
      /bleeding|blood in|severe\s+(?:abdominal|stomach|belly)\s+pain|લોહી\s*(?:\S+\s+)?(?:નીકળ|વહ|પડ)|પેટમાં\s*(?:તીવ્ર|સખત|ખૂબ)|खून\s*(?:\S+\s+)?(?:बह|आ|निकल)|पेट\s*में\s*(?:तेज|बहुत)/i,
    ],
    [
      /diarrh|loose\s+(?:motion|stool)|vomit|ઝાડા|ઊલટી|ઉલટી|दस्त|उल्टी/i,
      /very drowsy|sunken eyes|(?:can'?t|cannot|unable to|not able to)\s+(?:drink|keep\s+(?:\w+\s+)?down)|ખૂબ\s*સુસ્ત|આંખો\s*ઊંડી|પી\s*શક\S*\s*નથી|बहुत\s*सुस्त|आंखें\s*धंस|पी\s*नहीं\s*पा/i,
    ],
  ] as const
).map((pair) => pair.map((p) => new RegExp(simplify(p.source), p.flags)));

/** Different keyboards produce different characters for the same word. */
function simplify(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[\u2018\u2019\u02BC\u0060\u00B4]/g, "'") // curly apostrophes
    .replace(/[\u200B-\u200D\uFEFF]/g, '') // invisible joiners
    .replace(/\u0901/g, '\u0902') // साँस -> सांस
    .replace(/\u093C/g, ''); // ज़हर -> जहर
}

/** `earlier` is what the patient wrote before: one sign may be in each message. */
export function detectEmergencySymptom(text: string, earlier = ''): { isEmergency: boolean; reason: string } {
  const simple = simplify(text).replace(/\s+/g, ' ').trim();
  const all = simplify(`${earlier} ${text}`).replace(/\s+/g, ' ');
  const isEmergency =
    PATTERNS.some((p) => p.test(simple)) || TOGETHER.some((pair) => pair.every((p) => p.test(all)));
  return { isEmergency, reason: isEmergency ? text.trim() : '' };
}

export interface ReadingAlert {
  level: 'emergency' | 'doctor';
  message: Text;
  source: Pick<KnowledgeSource, 'title' | 'publisher' | 'url'>;
}

const NIH_PRESSURE = {
  title: 'Living With High Blood Pressure',
  publisher: 'NHLBI, US National Institutes of Health',
  url: 'https://www.nhlbi.nih.gov/health/high-blood-pressure/living-with',
};
const OXIMETRY = {
  title: 'Pulse Oximetry',
  publisher: 'MedlinePlus, US National Library of Medicine',
  url: 'https://medlineplus.gov/lab-tests/pulse-oximetry/',
};
const LOW_SUGAR = {
  title: 'Low blood sugar',
  publisher: 'MedlinePlus, US National Library of Medicine',
  url: 'https://medlineplus.gov/ency/article/000386.htm',
};

/**
 * What a single reading calls for, by the limits the linked pages give. There is no limit here for heart
 * rate, temperature or high sugar, because those pages give none that holds for everybody.
 */
export function readingAlert(v: Pick<VitalRecord, 'type' | 'value' | 'valueSecondary' | 'unit'>): ReadingAlert | null {
  if (v.type === 'blood_pressure' && (v.value >= 180 || (v.valueSecondary ?? 0) >= 120)) {
    return {
      level: 'emergency',
      source: NIH_PRESSURE,
      message: {
        en: 'This blood pressure is dangerously high and needs medical attention immediately. Call 108 now if there is chest pain, trouble breathing, severe headache, weakness, or a change in vision or speech.',
        gu: 'આ બ્લડ પ્રેશર જોખમી રીતે વધારે છે અને તરત તબીબી સારવાર જરૂરી છે. છાતીમાં દુખાવો, શ્વાસમાં તકલીફ, માથાનો તીવ્ર દુખાવો, નબળાઈ, અથવા દેખાવામાં કે બોલવામાં ફેરફાર હોય તો હમણાં જ 108 પર કૉલ કરો.',
        hi: 'यह ब्लड प्रेशर खतरनाक रूप से ज़्यादा है और तुरंत डॉक्टरी इलाज ज़रूरी है। सीने में दर्द, सांस में दिक्कत, तेज़ सिरदर्द, कमज़ोरी, या नज़र या बोली में बदलाव हो तो अभी 108 पर कॉल करें।',
      },
    };
  }
  if (v.type === 'spo2' && v.value <= 88) {
    return {
      level: 'emergency',
      source: OXIMETRY,
      message: {
        en: 'This oxygen level is very low. Get medical help immediately: call 108.',
        gu: 'ઓક્સિજનનું આ સ્તર ખૂબ ઓછું છે. તરત તબીબી મદદ લો: 108 પર કૉલ કરો.',
        hi: 'ऑक्सीजन का यह स्तर बहुत कम है। तुरंत डॉक्टरी मदद लें: 108 पर कॉल करें।',
      },
    };
  }
  if (v.type === 'spo2' && v.value <= 92) {
    return {
      level: 'doctor',
      source: OXIMETRY,
      message: {
        en: 'This oxygen level is low. Contact a doctor today. Call 108 if breathing is hard, or lips or face look blue.',
        gu: 'ઓક્સિજનનું આ સ્તર ઓછું છે. આજે જ ડૉક્ટરનો સંપર્ક કરો. શ્વાસ લેવો અઘરો હોય કે હોઠ અથવા ચહેરો ભૂરો લાગે તો 108 પર કૉલ કરો.',
        hi: 'ऑक्सीजन का यह स्तर कम है। आज ही डॉक्टर से संपर्क करें। सांस लेना कठिन हो, या होंठ या चेहरा नीला लगे तो 108 पर कॉल करें।',
      },
    };
  }
  if (v.type === 'blood_glucose') {
    const mgPerDl = /mmol/i.test(v.unit) ? v.value * 18 : v.value;
    if (mgPerDl < 54) {
      return {
        level: 'emergency',
        source: LOW_SUGAR,
        message: {
          en: 'This blood sugar is dangerously low. If the person is awake and can swallow, give fruit juice or sugar right away. Call 108 if they are confused, fainting, having a fit, or not better soon.',
          gu: 'આ શુગર જોખમી રીતે ઓછી છે. વ્યક્તિ જાગતી હોય અને ગળી શકતી હોય તો તરત ફળનો રસ કે ખાંડ આપો. મૂંઝવણ, બેભાન થવું, આંચકી હોય કે જલદી સારું ન થાય તો 108 પર કૉલ કરો.',
          hi: 'यह शुगर खतरनाक रूप से कम है। व्यक्ति जागा हो और निगल सके तो तुरंत फल का रस या चीनी दें। भ्रम, बेहोशी, दौरा हो या जल्दी ठीक न लगे तो 108 पर कॉल करें।',
        },
      };
    }
    if (mgPerDl < 70) {
      return {
        level: 'doctor',
        source: LOW_SUGAR,
        message: {
          en: 'This blood sugar is low. Take some fruit juice or sugar now and check again after 15 minutes. Tell your doctor if this happens often.',
          gu: 'આ શુગર ઓછી છે. હમણાં ફળનો રસ કે ખાંડ લો અને 15 મિનિટ પછી ફરી તપાસો. વારંવાર થાય તો ડૉક્ટરને જણાવો.',
          hi: 'यह शुगर कम है। अभी फल का रस या चीनी लें और 15 मिनट बाद फिर जांचें। बार-बार हो तो डॉक्टर को बताएं।',
        },
      };
    }
  }
  return null;
}

/** The most serious alert among the newest reading of each kind from the last day. */
export function recentAlert(vitals: VitalRecord[], now = Date.now()): ReadingAlert | null {
  const newest = new Map<string, VitalRecord>();
  for (const v of vitals) {
    const seen = newest.get(v.type);
    if (!seen || Date.parse(v.measuredAt) > Date.parse(seen.measuredAt)) newest.set(v.type, v);
  }
  const alerts = [...newest.values()]
    .filter((v) => now - Date.parse(v.measuredAt) < 86_400_000)
    .map(readingAlert)
    .filter((a) => a !== null);
  return alerts.find((a) => a.level === 'emergency') ?? alerts[0] ?? null;
}
