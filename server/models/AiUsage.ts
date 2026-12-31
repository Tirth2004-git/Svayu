import { defineModel, EXPIRES, requiredText, text } from './shared.ts';

/**
 * One request to Gemini, kept for 90 days. It holds no patient, question, answer or key, and none of
 * Google's text, which can quote a patient.
 */
export const AiUsage = defineModel(
  'AiUsage',
  'ai_usage',
  {
    at: { type: Date, required: true },
    requestId: text,
    model: requiredText,
    ok: { type: Boolean, required: true },
    ms: Number,
    inputTokens: Number,
    cachedTokens: Number,
    outputTokens: Number, // With thinking
    costUsd: Number, // An estimate. Missing when no price is known
    category: text, // Why it failed
    httpStatus: Number,
    providerCode: text,
    quotaId: text,
  },
  [[{ at: -1 }], EXPIRES],
);
