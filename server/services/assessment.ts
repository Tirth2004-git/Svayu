import type { AssistantResponse } from '../ai.ts';
import { diseaseNamed } from '../knowledge/library/index.ts';
import type { Language, PatientProfile } from '../types.ts';
import { defaultProfile } from './patientDefaults.ts';

type Consultation = AssistantResponse['consultation']['when'];

export const DISCLAIMER: Record<Language, string> = {
  en: 'This is information, not a diagnosis or a prescription, and it can be wrong. Only a doctor who examines you can confirm an illness or choose a medicine.',
  gu: 'આ માહિતી છે, નિદાન કે પ્રિસ્ક્રિપ્શન નથી, અને તેમાં ભૂલ હોઈ શકે છે. તમારી તપાસ કરનાર ડૉક્ટર જ બીમારીની ખાતરી કરી શકે અથવા દવા નક્કી કરી શકે.',
  hi: 'यह जानकारी है, निदान या पर्चा नहीं, और इसमें गलती हो सकती है। आपकी जांच करने वाले डॉक्टर ही बीमारी की पुष्टि कर सकते हैं या दवा चुन सकते हैं।',
};

const MISSING = {
  age: { en: 'Your age', gu: 'તમારી ઉંમર', hi: 'आपकी उम्र' },
  duration: {
    en: 'How long you have had this',
    gu: 'આ તકલીફ કેટલા સમયથી છે',
    hi: 'यह तकलीफ़ कब से है',
  },
  history: {
    en: 'Past illnesses (none are saved in your profile)',
    gu: 'અગાઉની બીમારીઓ (તમારી પ્રોફાઇલમાં કોઈ નોંધ નથી)',
    hi: 'पुरानी बीमारियां (आपकी प्रोफ़ाइल में कोई दर्ज नहीं है)',
  },
  allergies: {
    en: 'Allergies (none are saved in your profile)',
    gu: 'એલર્જી (તમારી પ્રોફાઇલમાં કોઈ નોંધ નથી)',
    hi: 'एलर्जी (आपकी प्रोफ़ाइल में कोई दर्ज नहीं है)',
  },
  medicines: {
    en: 'Medicines you take now (none are saved)',
    gu: 'હાલમાં લેવાતી દવાઓ (કોઈ નોંધ નથી)',
    hi: 'अभी ली जा रही दवाएं (कोई दर्ज नहीं है)',
  },
} satisfies Record<string, Record<Language, string>>;

/**
 * Age and sex, only when the patient gave them. A new profile starts with an age and a sex that nobody
 * entered, and those must not influence medical guidance.
 */
export function knownPerson(profile: PatientProfile, age?: number): { age?: number; sex?: string } {
  const untouched = defaultProfile(profile.id);
  const entered = profile.age !== untouched.age || profile.sex !== untouched.sex;
  return { age: age ?? (entered ? profile.age : undefined), sex: entered ? profile.sex : undefined };
}

export function missingFacts(
  known: { age?: number; duration: string; history: string[]; allergies: string[]; medicines: string[] },
  language: Language,
): string[] {
  const missing: Array<keyof typeof MISSING> = [];
  if (known.age === undefined) missing.push('age');
  if (!known.duration.trim()) missing.push('duration');
  if (known.history.length === 0) missing.push('history');
  if (known.allergies.length === 0) missing.push('allergies');
  if (known.medicines.length === 0) missing.push('medicines');
  return missing.map((key) => MISSING[key][language]);
}

const SOONEST_FIRST: Consultation[] = ['now', 'today', 'this_week', 'routine'];

/** The AI may ask for an earlier visit than these rules do, but never for a later one. */
function visitBy(answer: AssistantResponse, severity: string): Consultation {
  let latest: Consultation = 'routine';
  if (answer.possibleConditions.some((c) => c.urgency === 'soon')) latest = 'this_week';
  if (severity === 'severe' || answer.possibleConditions.some((c) => c.urgency === 'urgent')) latest = 'today';
  if (answer.stage === 'emergency') latest = 'now';
  const asked = SOONEST_FIRST.includes(answer.consultation.when) ? answer.consultation.when : 'this_week';
  return SOONEST_FIRST[Math.min(SOONEST_FIRST.indexOf(asked), SOONEST_FIRST.indexOf(latest))];
}

/** Adds what the server knows for certain to an answer from the AI. */
export function finishAssessment(
  answer: AssistantResponse,
  facts: { missing: string[]; severity: string; language: Language },
) {
  return {
    ...answer,
    possibleConditions: answer.possibleConditions.map((c) => ({ ...c, libraryId: diseaseNamed(c.name)?.id })),
    missingInformation: answer.stage === 'followup' ? [] : [...facts.missing, ...answer.missingInformation],
    consultation: { ...answer.consultation, when: visitBy(answer, facts.severity) },
    disclaimer: DISCLAIMER[facts.language],
  };
}

/** The answer to an emergency. It is written here in full, so it never waits for the AI. */
export function emergencyAnswer(language: Language, reported: string) {
  const text = EMERGENCY[language];
  return {
    stage: 'emergency' as const,
    reply: text.reply,
    followUpQuestions: [],
    possibleConditions: [],
    missingInformation: [],
    riskIndicators: [],
    nextSteps: text.doList,
    consultation: { when: 'now' as const, reason: text.management },
    uncertainty: '',
    causesAndRiskFactors: [],
    warningSigns: [reported],
    recommendedTests: [],
    imagingNeeds: '',
    recommendedSpecialist: text.specialist,
    clinicalManagement: [text.management],
    suggestedMedicines: [],
    suggestedNutrition: { summary: '', avoidFoods: [], meals: [] },
    homeCare: {
      doList: text.doList,
      avoidList: [text.avoid],
      hydrationAndRest: text.dispatcher,
      whenNotEnough: text.hospital,
    },
    treatmentSystems: { evidenceSupported: text.evidence, traditionalLimitedEvidence: text.traditional },
    disclaimer: text.disclaimer,
  };
}

const EMERGENCY = {
  en: {
    reply:
      'URGENT WARNING: Your symptoms may indicate a life-threatening medical emergency. Do NOT wait for online guidance. Call emergency services immediately (112 or 108 Ambulance in Gujarat/India) or go to the nearest hospital emergency department.',
    specialist: 'Emergency Department',
    management: 'Immediate in-person emergency assessment is required.',
    doList: ['Call 108 or 112 immediately', 'Do not drive yourself if experiencing chest pain or dizziness'],
    avoid: 'Do not delay care waiting for symptoms to pass',
    dispatcher: 'Follow emergency dispatcher instructions.',
    hospital: 'Immediate hospital care is needed right now.',
    evidence: 'Emergency hospital stabilization and physician evaluation.',
    traditional: 'Do NOT use home or traditional remedies in place of emergency care.',
    disclaimer: 'Emergency warning triggered immediately for patient safety.',
  },
  gu: {
    reply:
      'તાત્કાલિક ચેતવણી: તમારા લક્ષણો જીવલેણ કટોકટી સૂચવી શકે છે. ઓનલાઇન જવાબની રાહ ન જુઓ. તરત જ 108 (એમ્બ્યુલન્સ) અથવા 112 પર કૉલ કરો અથવા નજીકની હોસ્પિટલના ઇમરજન્સી વિભાગમાં જાઓ.',
    specialist: 'ઇમરજન્સી વિભાગ',
    management: 'તરત રૂબરૂ ઇમરજન્સી તપાસ જરૂરી છે.',
    doList: ['તરત 108 અથવા 112 પર કૉલ કરો', 'છાતીમાં દુખાવો કે ચક્કર હોય તો જાતે વાહન ન ચલાવો'],
    avoid: 'લક્ષણો જતાં રહેશે એમ માનીને રાહ ન જુઓ',
    dispatcher: 'ફોન પર ઇમરજન્સી સેવાની સૂચના મુજબ કરો.',
    hospital: 'હમણાં જ હોસ્પિટલની સારવાર જરૂરી છે.',
    evidence: 'હોસ્પિટલમાં ઇમરજન્સી સારવાર અને ડૉક્ટરની તપાસ.',
    traditional: 'ઇમરજન્સી સારવારને બદલે ઘરેલુ કે પરંપરાગત ઉપચાર ન કરો.',
    disclaimer: 'દર્દીની સલામતી માટે આ ચેતવણી તરત બતાવી છે.',
  },
  hi: {
    reply:
      'तत्काल चेतावनी: आपके लक्षण किसी गंभीर आपात स्थिति का संकेत हो सकते हैं। ऑनलाइन सलाह की प्रतीक्षा न करें। तुरंत 108 (एम्बुलेंस) या 112 पर कॉल करें या नजदीकी अस्पताल के इमरजेंसी विभाग में जाएं।',
    specialist: 'इमरजेंसी विभाग',
    management: 'तुरंत अस्पताल में आमने-सामने जांच ज़रूरी है।',
    doList: ['तुरंत 108 या 112 पर कॉल करें', 'सीने में दर्द या चक्कर हो तो खुद गाड़ी न चलाएं'],
    avoid: 'लक्षण अपने आप ठीक होने का इंतज़ार न करें',
    dispatcher: 'फ़ोन पर इमरजेंसी सेवा के निर्देश मानें।',
    hospital: 'अभी अस्पताल में इलाज ज़रूरी है।',
    evidence: 'अस्पताल में इमरजेंसी इलाज और डॉक्टर की जांच।',
    traditional: 'इमरजेंसी इलाज की जगह घरेलू या पारंपरिक उपाय न करें।',
    disclaimer: 'मरीज की सुरक्षा के लिए यह चेतावनी तुरंत दिखाई गई है।',
  },
};
