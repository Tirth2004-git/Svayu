import { SPEECH_MODEL, TEXT_MODEL } from './config.ts';

export interface Tokens {
  /** Includes the cached ones. */
  input: number;
  cached: number;
  /** Includes thinking, which Google bills as output. */
  output: number;
}

interface Price {
  /** When this price starts. */
  from: string;
  input: number;
  cached: number;
  output: number;
}

/**
 * US dollars for a million tokens in the standard paid tier, as read on 2026-12-31 from
 * https://aistudio.google.com/docs/pricing. Google can change them: then add a line with its start date.
 */
export const PRICES_CHECKED_ON = '2026-12-31';
const PRICES: Record<string, Price[]> = {
  [TEXT_MODEL]: [{ from: '2026-01-01T00:00:00Z', input: 1.5, cached: 0.075, output: 7.5 }],
  [SPEECH_MODEL]: [
    { from: '2026-01-01T00:00:00Z', input: 0.5, cached: 0.5, output: 6 },
    { from: '2027-01-01T08:00:00Z', input: 1, cached: 1, output: 12 }, // Midnight in California
  ],
};

/** Undefined when no price is known, which is not the same as free. */
export function estimateCostUsd(model: string, tokens: Tokens, at = new Date()): number | undefined {
  const price = PRICES[model]?.filter((p) => Date.parse(p.from) <= at.getTime()).at(-1);
  if (!price) return undefined;
  const cached = Math.min(tokens.cached, tokens.input);
  return ((tokens.input - cached) * price.input + cached * price.cached + tokens.output * price.output) / 1_000_000;
}
