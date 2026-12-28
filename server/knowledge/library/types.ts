import type { Language } from '../../types.ts';

export type Text = Record<Language, string>;

export interface Source {
  title: string;
  publisher: string;
  url: string;
  /** The date the publisher gives, or '' when the page has none. */
  publishedOn: string;
  /** When somebody last compared our text with the page. */
  checkedOn: string;
}

/** One thing a source says, in our own words: the source's key, then English, Gujarati and Hindi. */
export type Statement = readonly [source: string, en: string, gu: string, hi: string];

/** A doctor's approval of the text in all three languages. Nobody else may fill this in. */
export interface ClinicalReview {
  reviewer: string;
  registrationNumber: string;
  reviewedOn: string;
}

export const DISEASE_SECTIONS = [
  'overview', 'causes', 'symptoms', 'riskFactors', 'complications', 'diagnosis', 'treatment', 'prevention',
  'homeManagement', 'recovery', 'emergency', 'do', 'dont', 'diet', 'rest', 'hygiene', 'monitoring', 'seekHelp',
] as const;
export const MEDICINE_SECTIONS = [
  'uses', 'howToTake', 'sideEffects', 'interactions', 'contraindications', 'storage', 'seekHelp',
] as const;

export interface Entry<Section extends string> {
  id: string;
  name: Text;
  /** Names people and the AI use for it, in all three languages. */
  match: RegExp;
  sources: Record<string, Source>;
  /** A section the sources do not cover is left out. It is never filled in from memory. */
  sections: Partial<Record<Section, Statement[]>>;
  review: ClinicalReview | null;
}
export type Disease = Entry<(typeof DISEASE_SECTIONS)[number]>;
export interface Medicine extends Entry<(typeof MEDICINE_SECTIONS)[number]> {
  genericName: string;
  /** Brand names found on official labels. */
  brands: string[];
}
export interface LabPanel extends Entry<'about' | 'abnormal'> {}
