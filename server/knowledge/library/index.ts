import type { Language } from '../../types.ts';
import type { KnowledgeItem, KnowledgeProvider } from '../types.ts';
import { INFECTIONS } from './infections.ts';
import { LAB_PANELS } from './labTests.ts';
import { LONG_TERM } from './longTerm.ts';
import { MEDICINES } from './medicines.ts';
import { DISEASE_SECTIONS, MEDICINE_SECTIONS, type ClinicalReview, type Entry, type LabPanel, type Medicine } from './types.ts';

export const DISEASES = [...INFECTIONS, ...LONG_TERM];
export { LAB_PANELS, MEDICINES };

/** Readings and symptoms that should also bring an entry to the AI's attention. */
const RELATED: Record<string, RegExp> = {
  dengue: /mosquito|fever|મચ્છર|તાવ|मच्छर|बुखार/i,
  malaria: /mosquito|chills|મચ્છર|मच्छर/i,
  hypertension: /blood[ _]pressure|\bBP\b|બ્લડ પ્રેશર|રક્તચાપ|ब्लड प्रेशर|रक्तचाप/i,
  'type-2-diabetes': /blood[ _](?:sugar|glucose)|hba1c|excessive thirst|સુગર|શુગર|शुगर/i,
};

/** Different illnesses whose names contain the name of an entry. */
const NOT_THE_SAME =
  /type[- ]?1|type[- ]?one|insipidus|gestational|(?:pulmonary|portal|intracranial|ocular) hypertens|sickle|thalass|h(?:a)?emolytic|aplastic|pernicious|b[- ]?12|folate|cardiac asthma|ટાઇપ ?[1૧]|સિકલ|થેલેસેમિયા|टाइप ?[1१]|सिकल|थैलेसीमिया/i;

/** The library entry for a disease named by the AI, or null. */
export function diseaseNamed(name: string) {
  return NOT_THE_SAME.test(name) ? null : (DISEASES.find((d) => d.match.test(name)) ?? null);
}

export function medicineNamed(...names: string[]): Medicine | null {
  // A combination is a different product, and its label says other things
  const found = MEDICINES.filter((m) => names.some((n) => m.match.test(n)));
  return found.length === 1 && !names.some((n) => /\+|\/|\band\b|clavul/i.test(n)) ? found[0] : null;
}

export function panelsFor(testNames: string[]): LabPanel[] {
  return LAB_PANELS.filter((p) => testNames.some((n) => p.match.test(n)));
}

/** One item for each source, so that every fact stays with the page it came from. */
export function toItems(entry: Entry<string>): KnowledgeItem[] {
  const statements = Object.values(entry.sections).flatMap((s) => s ?? []);
  return Object.entries(entry.sources).map(([key, source]) => ({
    ...source,
    id: `${entry.id}-${key}`,
    summary: statements
      .filter(([from]) => from === key)
      .map(([, en]) => en)
      .join(' '),
    topics: entry.match,
  }));
}

export const libraryProvider: KnowledgeProvider = {
  name: 'library',
  search: async (text) =>
    [
      ...DISEASES.filter((d) => d.match.test(text)),
      ...MEDICINES.filter((m) => m.match.test(text)),
      ...DISEASES.filter((d) => !d.match.test(text) && RELATED[d.id]?.test(text)),
    ].flatMap(toItems),
};

export interface EntryView {
  id: string;
  name: string;
  /** Every section in order. `items` is empty when the checked sources do not cover it. */
  sections: Array<{ key: string; items: Array<{ text: string; source: number }> }>;
  review: ClinicalReview | null;
  genericName?: string;
  brands?: string[];
}

export function viewOf(entry: Entry<string>, keys: readonly string[], language: Language): EntryView {
  const column = { en: 1, gu: 2, hi: 3 } as const;
  const sourceKeys = Object.keys(entry.sources);
  return {
    id: entry.id,
    name: entry.name[language],
    sections: keys.map((key) => ({
      key,
      items: (entry.sections[key] ?? []).map((s) => ({ text: s[column[language]], source: sourceKeys.indexOf(s[0]) })),
    })),
    review: entry.review,
  };
}

export const diseaseView = (id: string, language: Language) => {
  const entry = DISEASES.find((d) => d.id === id);
  return entry && { view: viewOf(entry, DISEASE_SECTIONS, language), items: toItems(entry) };
};

export const medicineView = (entry: Medicine, language: Language) => ({
  view: { ...viewOf(entry, MEDICINE_SECTIONS, language), genericName: entry.genericName, brands: entry.brands },
  items: toItems(entry),
});
