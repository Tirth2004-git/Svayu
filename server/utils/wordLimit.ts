/** Counts visible text across a structured response, while preserving safety notes first. */
export function limitAnswerWords(value: unknown, maximumWords = 200): unknown {
  const budget = { remaining: maximumWords };
  const importantFirst = new Set(['disclaimer', 'safetyDisclaimer', 'consultDoctorNote']);

  const visit = (item: unknown): unknown => {
    if (typeof item === 'string') {
      const words = item.match(/\S+/gu) ?? [];
      if (words.length <= budget.remaining) {
        budget.remaining -= words.length;
        return item;
      }
      const kept = words.slice(0, Math.max(0, budget.remaining)).join(' ');
      budget.remaining = 0;
      return kept;
    }
    if (Array.isArray(item)) return item.map(visit);
    if (item && typeof item === 'object') {
      const entries = Object.entries(item);
      entries.sort(([left], [right]) => Number(importantFirst.has(right)) - Number(importantFirst.has(left)));
      return Object.fromEntries(entries.map(([key, child]) => [key, visit(child)]));
    }
    return item;
  };

  return visit(value);
}
