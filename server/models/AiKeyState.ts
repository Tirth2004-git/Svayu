import { defineModel, requiredText, text } from './shared.ts';

/**
 * How each Gemini key is doing with each model, shared by every running server. The id holds a hash of
 * the key, never the key. One more record per model, "project:...", is for limits that all keys share.
 * Times are in milliseconds.
 */
export const AiKeyState = defineModel('AiKeyState', 'ai_key_states', {
  model: requiredText,
  state: { type: String, enum: ['AVAILABLE', 'RATE_LIMITED', 'TEMPORARILY_UNAVAILABLE', 'INVALID', 'DISABLED'] },
  failures: Number, // In a row
  cooldownUntil: Number,
  probeUntil: Number, // One request is trying the key after a cooldown; the others leave it alone until then
  lastUsedAt: Number,
  lastSuccessAt: Number,
  lastFailureAt: Number,
  lastCategory: text,
  requests: Number,
  successes: Number,
  failed: Number,
});
