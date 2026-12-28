import type { Language } from '../types.ts';

const ASK_DOCTOR: Record<Language, string> = {
  en: '(dose: ask your doctor)',
  gu: '(ડોઝ: ડૉક્ટરને પૂછો)',
  hi: '(खुराक: डॉक्टर से पूछें)',
};

const NUMBER = '[\\d०-९૦-૯]+(?:[.,][\\d०-९૦-૯]+)?';
// An amount of medicine. Laboratory values such as "110 mg/dL" are left alone.
const AMOUNT = new RegExp(
  `${NUMBER}(?:\\s?(?:-|–|to)\\s?${NUMBER})?[\\s-]?(?:(?:mg|mcg|µg|milligrams?|micrograms?|IU|tablets?|capsules?|pills?|puffs?)\\b|मि\\.?\\s?ग्रा|एमजी|गोली|गोलियां|મિ\\.?\\s?ગ્રા|એમજી|ગોળી)(?!\\s?\\/\\s?(?:dl|l|ml)\\b)`,
  'gi',
);

export function withholdDoses(text: string, language: Language): string {
  return text.replace(AMOUNT, ASK_DOCTOR[language]);
}

/**
 * Removes medicine amounts from every text in an AI answer. The instructions already forbid them, but
 * a model can ignore instructions, and a wrong dose can hurt someone.
 */
export function withholdDosesIn<T>(value: T, language: Language): T {
  if (typeof value === 'string') return withholdDoses(value, language) as T;
  if (Array.isArray(value)) return value.map((v) => withholdDosesIn(v, language)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withholdDosesIn(v, language)])) as T;
  }
  return value;
}

// Nutrients are measured in mg too, and a limit such as "less than 2000 mg of sodium" is useful advice
const NUTRIENT =
  /sodium|salt|potassium|calcium|iron|phosph|magnesium|zinc|cholesterol|omega|vitamin|caffeine|सोडियम|नमक|पोटे|पोटै|कैल्शियम|आयरन|लौह|विटामिन|फॉस्फ|સોડિયમ|મીઠું|મીઠા|પોટે|કેલ્શિયમ|આયર્ન|લોહતત્ત્વ|વિટામિન|ફોસ્ફ/i;

/** For food advice: removes medicine amounts sentence by sentence, and leaves amounts of nutrients. */
export function withholdDosesInDiet<T>(value: T, language: Language): T {
  if (typeof value === 'string') {
    const sentences = value.split(/(?<=[.!?।;\n])/);
    return sentences.map((s) => (NUTRIENT.test(s) ? s : withholdDoses(s, language))).join('') as T;
  }
  if (Array.isArray(value)) return value.map((v) => withholdDosesInDiet(v, language)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withholdDosesInDiet(v, language)])) as T;
  }
  return value;
}

const NOT_A_PERCENTAGE: Record<Language, string> = {
  en: '(cannot be given as a number)',
  gu: '(આંકડામાં કહી શકાય નહીં)',
  hi: '(संख्या में नहीं बताया जा सकता)',
};
const LIKELIHOOD =
  /chance|probab|likel|confiden|certain|possib|risk score|શક્યતા|સંભાવના|ખાતરી|संभावना|आशंका|यकीन/i;
const MEASURED = /spo2|oxygen|a1c|h(?:a)?ematocrit|humidity|ઓક્સિજન|ऑक्सीजन/i;
const PERCENTAGE = /[\d०-९૦-૯]+(?:[.,][\d०-९૦-૯]+)?(?:\s?(?:-|–|to)\s?[\d०-९૦-૯]+)?\s?(?:%|per\s?cent|percent|ટકા|प्रतिशत|फीसदी)/gi;

/**
 * Removes "80% chance of dengue". The AI has no validated way to calculate such a number, so showing it
 * would mislead. Measured values such as "SpO2 95%" stay.
 */
export function withholdLikelihoods<T>(value: T, language: Language): T {
  if (typeof value === 'string') {
    return value
      .split(/(?<=[.!?।;\n])(?=\s)/)
      .map((s) => (LIKELIHOOD.test(s) && !MEASURED.test(s) ? s.replace(PERCENTAGE, NOT_A_PERCENTAGE[language]) : s))
      .join('') as T;
  }
  if (Array.isArray(value)) return value.map((v) => withholdLikelihoods(v, language)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withholdLikelihoods(v, language)])) as T;
  }
  return value;
}

const NSAID =
  /ibuprofen|aspirin|acetylsalicylic|diclofenac|naproxen|aceclofenac|ketorolac|mefenamic|indomethacin|piroxicam|etoricoxib|celecoxib|nimesulide|\bNSAID|brufen|combiflam|disprin|ecosprin|voveran|આઇબુપ્રોફેન|એસ્પિરિન|ડાઇક્લોફેનેક|आइबुप्रोफेन|इबुप्रोफेन|एस्पिरिन|डाइक्लोफेनाक/i;

/** An allergy to one medicine of a group counts for the whole group. */
const ALLERGY_GROUPS: Array<{ allergy: RegExp; medicines: RegExp }> = [
  {
    // Labels warn people with a penicillin allergy about cephalosporins too
    allergy: /penicill|amox[iy]cill|ampicill|cephalosporin|\bcef|પેનિસિલિન|એમોક્સિસિલિન|पेनिसिलिन|एमोक्सिसिलिन/i,
    medicines: /cillin|amoxyclav|co-?amoxiclav|augmentin|\bmox\b|cef|ceph|સિલિન|सिलिन/i,
  },
  { allergy: NSAID, medicines: NSAID },
  {
    allergy: /sulfa|sulpha|sulfon|sulphon|co-?trimoxazole|સલ્ફા|सल्फा/i,
    medicines: /sulfameth|sulphameth|sulfadiaz|co-?trimoxazole|bactrim|septran/i,
  },
  {
    allergy: /paracetamol|acetaminophen|પેરાસિટામોલ|पैरासिटामोल/i,
    medicines: /paracetamol|acetaminophen|crocin|calpol|\bdolo\b|combiflam|tylenol|પેરાસિટામોલ|पैरासिटामोल/i,
  },
];

/** True when a medicine, or one of its close relatives, is something the patient is allergic to. */
export function matchesAllergy(names: string[], allergies: string[]): boolean {
  const text = names.join(' ').toLowerCase();
  return allergies.some((a) => {
    const allergy = a.trim().toLowerCase();
    if (allergy.length < 3) return false;
    return (
      text.includes(allergy) || ALLERGY_GROUPS.some((g) => g.allergy.test(allergy) && g.medicines.test(text))
    );
  });
}

/** Painkillers such as ibuprofen raise the risk of bleeding in dengue (WHO) and can harm an unborn baby (FDA label). */
export function isUnsafePainkiller(names: string[], situation: string): boolean {
  return (
    NSAID.test(names.join(' ')) &&
    /dengue|pregnan|ડેન્ગ્યુ|ડેંગ્યુ|ગર્ભવતી|ગર્ભાવસ્થા|डेंगू|डेंग्यू|गर्भवती|गर्भावस्था/i.test(situation)
  );
}
