import { defineModel, EXPIRES, requiredText, text } from './shared.ts';

/**
 * One failed try at a Gemini request, kept for 30 days. `message` is our own wording with Google's codes:
 * Google's text can quote a patient, so it is never saved. Neither is any part of a key.
 */
export const AiFailure = defineModel(
  'AiFailure',
  'ai_failures',
  {
    requestId: text,
    at: requiredText,
    model: requiredText,
    key: requiredText, // An alias, such as KEY_2
    quotaGroup: requiredText,
    attempt: Number,
    httpStatus: Number,
    providerCode: text,
    category: requiredText,
    message: requiredText,
    cooldownMs: Number,
    nextKeyTried: Boolean,
  },
  [[{ at: -1 }], EXPIRES],
);
