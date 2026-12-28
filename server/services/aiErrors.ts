import type { Response } from 'express';
import { describeDatabaseError } from '../database/errors.ts';
import { AccountGoneError, ConflictError } from '../repositories/records.ts';
import { errorFields, logger } from '../utils/logger.ts';

/** The AI service's own message can quote what the patient wrote, so it is neither logged nor returned. */
export function handleAiError(res: Response, err: unknown) {
  // Not the AI's fault, so handleErrors answers these
  if (err instanceof ConflictError || err instanceof AccountGoneError || describeDatabaseError(err)) throw err;
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'GEMINI_API_KEY_MISSING') {
    return res.status(503).json({
      error: 'AI service key is not configured yet. Please check Settings > Secrets.',
    });
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(msg)) {
    logger.error('ai_key_refused');
    return res.status(403).json({
      error: 'AI service key could not be validated. Please check Settings > Secrets.',
    });
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    logger.warn('ai_limit_reached');
    return res.status(429).json({
      error: 'AI usage limit reached temporarily. Please wait a moment and try again.',
    });
  }
  logger.error('ai_request_failed', { requestId: res.req.requestId, ...errorFields(err) });
  return res.status(500).json({ error: 'The AI service could not answer this time. Please try again.' });
}
