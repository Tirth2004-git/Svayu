import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { logger } from '../utils/logger.ts';

const MINUTE = 60_000;

/** Counts are kept in this server's memory, so run one server or add a shared store before scaling out. */
function limit(
  name: string,
  windowMs: number,
  max: number,
  error: string,
  keyGenerator?: (req: Request) => string,
  failuresOnly = false,
) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: failuresOnly,
    keyGenerator: keyGenerator ?? ((req) => ipKeyGenerator(req.ip ?? '')),
    handler: (req, res) => {
      logger.warn('rate_limited', { limit: name, requestId: req.requestId });
      res.status(429).json({ error });
    },
  });
}

const WAIT = 'Too many attempts. Please wait a few minutes and try again.';
const email = (req: Request) =>
  String(req.body?.email ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 200);

export const apiLimit = limit('api', MINUTE, 600, 'Too many requests. Please wait a minute and try again.');
/** Wrong passwords for one account from anywhere, so guessing cannot be spread over many addresses. */
export const loginAccountLimit = limit('login_account', 15 * MINUTE, 10, WAIT, (req) => `account:${email(req)}`, true);
export const loginAddressLimit = limit('login_address', 15 * MINUTE, 50, WAIT, undefined, true);
export const registerLimit = limit(
  'register',
  60 * MINUTE,
  30,
  'Too many new accounts from this network. Please try again later.',
);
/** Every request counts, since each one can send an email. */
export const resetAccountLimit = limit('reset_account', 60 * MINUTE, 5, WAIT, (req) => `reset:${email(req)}`);
export const resetAddressLimit = limit('reset_address', 60 * MINUTE, 20, WAIT);
export const adminLimit = limit('admin_login', 15 * MINUTE, 10, WAIT, undefined, true);
/** The passcode is shared, so guesses spread over many addresses are counted together as well. */
export const adminTotalLimit = limit('admin_login_total', 15 * MINUTE, 100, WAIT, () => 'admin', true);
export const otpLimit = limit('otp', 15 * MINUTE, 30, WAIT);
/** AI answers cost money, so each patient has a generous hourly allowance. */
export const aiLimit = limit(
  'ai',
  60 * MINUTE,
  60,
  'You have used the AI features many times this hour. Please try again later.',
  (req) => `patient:${req.account?.userId}`,
);
export const uploadLimit = limit(
  'upload',
  60 * MINUTE,
  60,
  'You have uploaded many files this hour. Please try again later.',
  (req) => `patient:${req.account?.userId}`,
);

/** The routes under /api/ai accept files as base64 text of up to this length, which is about 7 MB. */
const MAX_AI_FILE_TEXT = 10_000_000;
export const aiFileLimit: RequestHandler = (req, res, next) => {
  const tooLarge = [req.body?.fileBase64, req.body?.imageBase64].some(
    (file) => typeof file === 'string' && file.length > MAX_AI_FILE_TEXT,
  );
  if (tooLarge) return res.status(413).json({ error: 'That file is too large. Please use one of up to 7 MB.' });
  next();
};
