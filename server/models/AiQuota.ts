import { defineModel, EXPIRES, requiredText } from './shared.ts';

/** Daily Gemini request counters. They contain only an account id, India-local date, count and expiry. */
export const AiQuota = defineModel(
  'AiQuota',
  'ai_quotas',
  {
    userId: requiredText,
    day: requiredText,
    requests: { type: Number, required: true, default: 0 },
    inFlightUntil: Date,
    leaseId: String,
  },
  [[{ userId: 1, day: 1 }, { unique: true }], EXPIRES],
);
