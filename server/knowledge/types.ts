import type { Language } from '../types.ts';

export interface KnowledgeItem {
  id: string;
  title: string;
  publisher: string;
  url: string;
  /** A short summary, in our own words, of what the page says. */
  summary: string;
  /** The date the publisher gives for the page. */
  publishedOn: string;
  /** When somebody last compared the summary with the page. */
  checkedOn: string;
  topics: RegExp;
}

export interface KnowledgeSource {
  title: string;
  publisher: string;
  url: string;
  publishedOn: string;
  checkedOn: string;
  /** True when nobody has compared it with the page for a year. The app tells the reader. */
  mayBeOutdated: boolean;
}

/**
 * Where trusted medical information comes from. The built-in providers search checked lists.
 * Another one, such as ICMR workflows or WHO ICD-11, can be added to the list in index.ts.
 */
export interface KnowledgeProvider {
  name: string;
  search: (text: string, language: Language) => Promise<KnowledgeItem[]>;
}
