import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import { describeDatabaseError } from '../database/errors.ts';
import { AccountGoneError, ConflictError } from '../repositories/records.ts';
import { errorFields, logger } from './logger.ts';

const MAX_ATTEMPTS = 5;

/**
 * Wraps an async route. When two requests change the same record at once, the later one runs again
 * with fresh data. Pass retry: false for a route that does something it must not repeat, such as
 * calling a paid AI service or sending an SMS.
 */
export function route(
  handler: (req: Request, res: Response) => Promise<unknown>,
  { retry = true }: { retry?: boolean } = {},
): RequestHandler {
  return async (req, res, next) => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await handler(req, res);
        return;
      } catch (err) {
        if (err instanceof ConflictError && retry && attempt < MAX_ATTEMPTS && !res.headersSent) {
          await new Promise((resolve) => setTimeout(resolve, Math.random() * 40 * attempt));
          continue;
        }
        return next(err);
      }
    }
  };
}

/** An error whose message is written for the person using the app. */
export class HttpError extends Error {
  status: number;
  /** Added to the answer beside the message. */
  details?: object;

  constructor(status: number, message: string, details?: object) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Turns any error into a JSON answer. Unexpected ones are logged here and never described to the caller. */
export const handleErrors: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.details });
  if (err instanceof ConflictError) {
    return res.status(409).json({ error: 'This was changed somewhere else at the same time. Please try again.' });
  }
  if (err instanceof AccountGoneError) return res.status(401).json({ error: 'Please sign in to continue.' });
  const problem = describeDatabaseError(err);
  if (problem) {
    const level = problem.status === 503 ? 'error' : 'warn';
    logger[level](problem.event, { requestId: req.requestId, fields: problem.fields, ...errorFields(err) });
    if (problem.status === 503) res.setHeader('Retry-After', '5');
    return res.status(problem.status).json({ error: problem.message, requestId: req.requestId });
  }
  if (err?.type === 'entity.too.large' || err?.code === 'LIMIT_FILE_SIZE')
    return res.status(413).json({ error: 'That file is too large.' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request could not be read.' });
  if (err?.name === 'MulterError') return res.status(400).json({ error: 'Please send one file in the "file" field.' });
  logger.error('request_failed', { requestId: req.requestId, ...errorFields(err) });
  res.status(500).json({ error: 'Something went wrong. Please try again.', requestId: req.requestId });
};
