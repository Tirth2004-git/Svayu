import type { Response } from 'express';
import { describeDatabaseError } from '../database/errors.ts';
import { AiUnavailableError } from '../gemini/service.ts';
import { AccountGoneError, ConflictError } from '../repositories/records.ts';
import { errorFields, logger } from '../utils/logger.ts';

/** So that a refused key, which waits until somebody corrects it, does not tell people to come back in a year. */
const LONGEST_RETRY_AFTER_S = 3600;
const UNAVAILABLE = 'Svayu AI is temporarily unavailable due to provider limits.';

/** The AI service's own message can quote what the patient wrote, so it is neither logged nor returned. */
export function handleAiError(res: Response, err: unknown) {
  // Not the AI's fault, so handleErrors answers these
  if (err instanceof ConflictError || err instanceof AccountGoneError || describeDatabaseError(err)) throw err;
  const { requestId } = res.req;
  if (err instanceof AiUnavailableError) {
    if (err.reason === 'not_configured') {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'AI_NOT_CONFIGURED',
        requestId,
      });
    }
    logger.error('ai_unavailable', { requestId, reason: err.reason, retryAfterMs: err.retryAfterMs });
    const retryAfter = Math.min(LONGEST_RETRY_AFTER_S, Math.max(1, Math.ceil((err.retryAfterMs ?? 5000) / 1000)));
    // The chat keeps the message, with a button to send it again. Other pages keep what was filled in
    const kept = res.req.path.endsWith('/assistant') ? 'Your message has been preserved.' : 'Nothing was saved.';
    const error = `${UNAVAILABLE} ${kept} Please try again shortly.`;
    res.setHeader('Retry-After', String(retryAfter));
    if (err.reason === 'rate_limited' || err.reason === 'project_quota') {
      return res.status(429).json({
        error,
        code: 'AI_LIMIT_REACHED',
        retryAfter,
        requestId,
      });
    }
    return res.status(503).json({
      error,
      code: 'AI_UNAVAILABLE',
      retryAfter,
      requestId,
    });
  }
  logger.error('ai_request_failed', { requestId, ...errorFields(err) });
  return res.status(500).json({ error: 'The AI service could not answer this time. Please try again.' });
}
