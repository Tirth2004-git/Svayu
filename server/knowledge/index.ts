import type { Language } from '../types.ts';
import { curatedProvider } from './curated.ts';
import { libraryProvider } from './library/index.ts';
import type { KnowledgeItem, KnowledgeProvider, KnowledgeSource } from './types.ts';

export { EMERGENCY_GUIDE } from './curated.ts';
export type { KnowledgeItem, KnowledgeProvider, KnowledgeSource } from './types.ts';

const PROVIDERS: KnowledgeProvider[] = [curatedProvider, libraryProvider];
const MAX_ITEMS = 7;
const REVIEW_EVERY_MS = 365 * 86_400_000;

/** Trusted information about what a patient describes. Empty when nothing matches: it never guesses. */
export async function findKnowledge(text: string, language: Language): Promise<KnowledgeItem[]> {
  const found = await Promise.all(PROVIDERS.map((p) => p.search(text, language).catch(() => [])));
  return found.flat().slice(0, MAX_ITEMS);
}

export function toSources(items: KnowledgeItem[], now = Date.now()): KnowledgeSource[] {
  return items.map(({ title, publisher, url, publishedOn, checkedOn }) => ({
    title,
    publisher,
    url,
    publishedOn,
    checkedOn,
    mayBeOutdated: now - Date.parse(checkedOn) > REVIEW_EVERY_MS,
  }));
}

/** For the AI's instructions. */
export function asPromptText(items: KnowledgeItem[]): string {
  if (items.length === 0) return 'None found for this question. Say plainly where you are uncertain.';
  return items.map((i) => `- ${i.title} (${i.publisher}${i.publishedOn && `, ${i.publishedOn}`}): ${i.summary}`).join('\n');
}
