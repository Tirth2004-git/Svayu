import type { Language } from '../../types';
import { BODY_PARTS } from '../BodyDiagram';

/** What the patient chose in the health details panel. Every part is optional. */
export interface HealthDetails {
  area: string;
  symptoms: string[];
  duration: string;
  /** From 1 to 10. 0 means it was not chosen. */
  score: number;
  other: string;
  /** Null until the patient changes the age from their profile. */
  age: string | null;
  risks: string;
}

export const NO_DETAILS: HealthDetails = { area: '', symptoms: [], duration: '', score: 0, other: '', age: null, risks: '' };

type Choice = { id: string; labels: Record<Language, string> };

export const SYMPTOMS: Choice[] = [
  { id: 'fever', labels: { en: 'Fever', gu: 'તાવ', hi: 'बुखार' } },
  { id: 'headache', labels: { en: 'Headache', gu: 'માથાનો દુખાવો', hi: 'सिरदर्द' } },
  { id: 'cough', labels: { en: 'Cough', gu: 'ઉધરસ', hi: 'खांसी' } },
  { id: 'cold', labels: { en: 'Cold', gu: 'શરદી', hi: 'जुकाम' } },
  { id: 'throat', labels: { en: 'Sore throat', gu: 'ગળામાં દુખાવો', hi: 'गले में दर्द' } },
  { id: 'vomiting', labels: { en: 'Vomiting', gu: 'ઊલટી', hi: 'उल्टी' } },
  { id: 'stomach', labels: { en: 'Stomach pain', gu: 'પેટમાં દુખાવો', hi: 'पेट दर्द' } },
  { id: 'loose', labels: { en: 'Loose motions', gu: 'ઝાડા', hi: 'दस्त' } },
  { id: 'body', labels: { en: 'Body pain', gu: 'શરીરનો દુખાવો', hi: 'बदन दर्द' } },
  { id: 'weakness', labels: { en: 'Weakness', gu: 'નબળાઈ', hi: 'कमजोरी' } },
  { id: 'dizziness', labels: { en: 'Dizziness', gu: 'ચક્કર', hi: 'चक्कर' } },
  { id: 'swelling', labels: { en: 'Swelling', gu: 'સોજો', hi: 'सूजन' } },
  { id: 'rash', labels: { en: 'Skin rash', gu: 'ચામડી પર ચકામા', hi: 'त्वचा पर दाने' } },
  // These two make the server show the emergency warning at once
  { id: 'breathing', labels: { en: 'Difficulty breathing', gu: 'શ્વાસ લેવામાં તકલીફ', hi: 'सांस लेने में तकलीफ' } },
  { id: 'chest', labels: { en: 'Chest pain', gu: 'છાતીમાં દુખાવો', hi: 'सीने में दर्द' } },
];

export const DURATIONS: Choice[] = [
  { id: 'today', labels: { en: 'Since today', gu: 'આજથી', hi: 'आज से' } },
  { id: '2-3d', labels: { en: '2–3 days', gu: '2–3 દિવસ', hi: '2–3 दिन' } },
  { id: '4-7d', labels: { en: '4–7 days', gu: '4–7 દિવસ', hi: '4–7 दिन' } },
  { id: '1-4w', labels: { en: '1–4 weeks', gu: '1–4 અઠવાડિયાં', hi: '1–4 हफ़्ते' } },
  { id: '1m+', labels: { en: 'Over a month', gu: 'એક મહિનાથી વધુ', hi: 'एक महीने से ज़्यादा' } },
];

const label = (list: Choice[], id: string, language: Language) => list.find((c) => c.id === id)?.labels[language] ?? '';
export const areaLabel = (id: string, language: Language) => label(BODY_PARTS, id, language) || id;

export function severityOf(score: number): 'mild' | 'moderate' | 'severe' | undefined {
  if (!score) return undefined;
  return score <= 3 ? 'mild' : score <= 6 ? 'moderate' : 'severe';
}

const cleanAge = (age: string | null) => (age !== null && /^\d{1,3}$/.test(age) && Number(age) <= 120 ? Number(age) : undefined);


/** The chosen details in words, for the chips above a message. */
export function detailLabels(d: HealthDetails, language: Language): string[] {
  const age = cleanAge(d.age);
  return [
    d.area && areaLabel(d.area, language),
    // In the order of the list, whatever order they were tapped in
    ...SYMPTOMS.filter((s) => d.symptoms.includes(s.id)).map((s) => s.labels[language]),
    d.other.trim(),
    label(DURATIONS, d.duration, language),
    d.score ? `${d.score}/10` : '',
    age === undefined ? '' : `${{ en: 'Age', gu: 'ઉંમર', hi: 'उम्र' }[language]} ${age}`,
    d.risks.trim(),
  ].filter(Boolean);
}

export const hasDetails = (d: HealthDetails) => detailLabels(d, 'en').length > 0;

/** The same details as the fields of `POST /api/ai/assistant`. Whatever was not chosen is left out. */
export function detailFields(d: HealthDetails, language: Language) {
  const chosen = SYMPTOMS.filter((s) => d.symptoms.includes(s.id)).map((s) => s.labels[language]);
  return {
    bodyLocation: d.area,
    duration: label(DURATIONS, d.duration, language),
    severity: severityOf(d.score),
    severityScore: d.score || undefined,
    associatedSymptoms: [...chosen, d.other.trim()].filter(Boolean).join(', '),
    age: cleanAge(d.age),
    riskFactors: d.risks.trim(),
  };
}
