import type { KnowledgeItem, KnowledgeProvider } from './types.ts';

const CHECKED = '2026-12-28';
const MEDLINEPLUS = 'MedlinePlus, US National Library of Medicine';

/**
 * Add an entry only after reading the page itself, and set checkedOn to that day. Summaries say what
 * the page says and nothing more: no doses, and no advice of our own. These are for symptoms: diseases,
 * medicines and lab tests are in library/.
 */
export const CURATED: KnowledgeItem[] = [
  {
    id: 'medlineplus-fever',
    title: 'Fever',
    publisher: MEDLINEPLUS,
    url: 'https://medlineplus.gov/ency/article/003090.htm',
    summary:
      'Adults should contact a health professional right away for a fever that stays at or rises above 39.4°C, lasts longer than 48 to 72 hours, comes with a new rash, bruises or painful urination, or happens with a serious illness or weak immune system.',
    publishedOn: '2024-07-31',
    checkedOn: CHECKED,
    topics: /fever|high temperature|chills|તાવ|बुखार|बुख़ार|ज्वर/i,
  },
  {
    id: 'medlineplus-headache-danger',
    title: 'Headaches - danger signs',
    publisher: MEDLINEPLUS,
    url: 'https://medlineplus.gov/ency/patientinstructions/000424.htm',
    summary:
      'Emergency care is needed for a sudden, explosive headache, the worst headache ever, a headache after a head injury, one that gets worse over 24 hours, or one with slurred speech, confusion, or fever with a stiff neck.',
    publishedOn: '2025-10-27',
    checkedOn: CHECKED,
    topics: /head\s?ache|migraine|માથાનો દુખાવો|માથું દુખ|सिर ?दर्द|सिर में दर्द|सरदर्द/i,
  },
  {
    id: 'medlineplus-cough',
    title: 'Cough',
    publisher: MEDLINEPLUS,
    url: 'https://medlineplus.gov/ency/article/003072.htm',
    summary:
      'Shortness of breath, or a swollen face or throat with trouble swallowing, is an emergency. A cough that brings up blood, lasts beyond 10 to 14 days, or comes with fever, weight loss, night sweats or possible contact with tuberculosis needs a health professional right away.',
    publishedOn: '2025-04-01',
    checkedOn: CHECKED,
    topics: /cough|phlegm|ઉધરસ|ખાંસી|કફ|खांसी|खाँसी|बलगम/i,
  },
  {
    id: 'medlineplus-breathing',
    title: 'Breathing difficulty',
    publisher: MEDLINEPLUS,
    url: 'https://medlineplus.gov/ency/article/003075.htm',
    summary:
      'Breathing difficulty that comes on suddenly or makes talking hard is an emergency. Breathlessness at rest or with slight activity, or that wakes a person at night, and wheezing should be seen by a health professional.',
    publishedOn: '2025-04-01',
    checkedOn: CHECKED,
    topics: /breath|wheez|શ્વાસ|सांस|साँस/i,
  },
  {
    id: 'medlineplus-abdominal-pain',
    title: 'Abdominal pain',
    publisher: MEDLINEPLUS,
    url: 'https://medlineplus.gov/ency/article/003120.htm',
    summary:
      'Medical help is needed right away for sudden sharp belly pain, a rigid or tender belly, blood in vomit or stool, being unable to pass stool, trouble breathing, a recent injury to the belly, or belly pain in pregnancy.',
    publishedOn: '2026-01-13',
    checkedOn: CHECKED,
    topics: /abdom|stomach|belly|પેટ|पेट/i,
  },
];

export const EMERGENCY_GUIDE: KnowledgeItem = {
  id: 'medlineplus-emergency',
  title: 'When to use the emergency room - adult',
  publisher: MEDLINEPLUS,
  url: 'https://medlineplus.gov/ency/patientinstructions/000593.htm',
  summary:
    'An ambulance is needed for choking, stopped breathing, severe chest pain or pressure, severe shortness of breath, sudden weakness or drooping on one side, sudden inability to speak, see or move, a head injury with fainting or confusion, or a seizure longer than one minute.',
  publishedOn: '2026-07-15',
  checkedOn: CHECKED,
  topics: /(?!)/, // Always offered separately, never by search
};

export const curatedProvider: KnowledgeProvider = {
  name: 'curated',
  search: async (text) => CURATED.filter((item) => item.topics.test(text)),
};
