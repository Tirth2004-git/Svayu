/** Sends email through Brevo's transactional API. Server only: the key never reaches the app. */
import { otpConsoleLogEnabled, parseSender } from '../config.ts';
import { EmailCount } from '../models/index.ts';
import type { EmailContent } from './emailTemplates.ts';
import { HttpError } from './http.ts';
import { errorFields, logger } from './logger.ts';

const value = (name: string) => process.env[name]?.trim() || '';
/** Settings that only tests use. In production they are ignored, so the key can only ever go to Brevo. */
const testValue = (name: string) => (process.env.NODE_ENV === 'production' ? '' : value(name));

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const FREE_PLAN_DAILY_LIMIT = 300;

/** One-time codes work for five minutes, and a new one can be asked for after a minute. */
export const CODE_MS = Number(testValue('TEST_CODE_MS')) || 5 * 60_000;
export const COOLDOWN_MS = Number(testValue('TEST_COOLDOWN_MS')) || 60_000;
export const MAX_CODE_ATTEMPTS = 5;


/** When this is chosen, new accounts must prove their email address, even while the key is missing. */
export const emailRequired = () => value('EMAIL_PROVIDER').toLowerCase() === 'brevo';
export const emailConfigured = () =>
  Boolean(emailRequired() && value('BREVO_API_KEY') && parseSender(value('EMAIL_FROM')) && value('APP_URL'));

// Set after an answer that will not change soon, such as a refused key, so that Brevo is not asked again and again
const PAUSE_MS = 5 * 60_000;
let pausedUntil = 0;

const today = () => new Date().toISOString().slice(0, 10);
const dailyLimit = () => {
  const chosen = Number(value('EMAIL_DAILY_LIMIT'));
  return Number.isInteger(chosen) && chosen > 0 ? chosen : FREE_PLAN_DAILY_LIMIT;
};

/** Counts one email. False when today's allowance is used up. Two servers share the same count. */
async function takeFromAllowance(): Promise<boolean> {
  const filter = { _id: today() as never, count: { $lt: dailyLimit() } };
  const update = { $inc: { count: 1 }, $setOnInsert: { expireAt: new Date(Date.now() + 7 * 86_400_000) } };
  try {
    await EmailCount.collection.updateOne(filter, update, { upsert: true });
    return true;
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    // The day exists already: either the limit is reached, or two first emails came together
    return (await EmailCount.collection.updateOne(filter, { $inc: { count: 1 } })).matchedCount > 0;
  }
}

const returnToAllowance = () =>
  EmailCount.collection.updateOne({ _id: today() as never, count: { $gt: 0 } }, { $inc: { count: -1 } });

/**
 * Refuses before anything is saved when no email can go out. The answer is the same for everyone, so it
 * says nothing about whether an address has an account.
 */
export async function checkEmailAvailable(notSetUp: string): Promise<void> {
  if (!emailConfigured()) {
    if (otpConsoleLogEnabled()) return;
    throw new HttpError(503, notSetUp);
  }
  const used = (await EmailCount.collection.findOne({ _id: today() as never }))?.count ?? 0;
  if (pausedUntil > Date.now() || used >= dailyLimit()) {
    throw new HttpError(503, 'Emails cannot be sent at the moment. Please try again later.');
  }
}

/** `unknown` means that Brevo did not answer in time, so the email may still arrive. */
export type Delivery = 'sent' | 'failed' | 'unknown';

/**
 * Hands one email to Brevo. It is never repeated automatically, because that could send it twice.
 * Never throws, and never logs the address, the message or a code.
 */
export async function sendEmail(to: string, content: EmailContent, consoleLine: string): Promise<Delivery> {
  try {
    if (!emailConfigured()) {
      if (!otpConsoleLogEnabled()) return 'failed';
      console.log(consoleLine);
      return 'sent';
    }
    if (pausedUntil > Date.now()) return 'failed';
    if (!(await takeFromAllowance())) {
      logger.error('email_daily_limit_reached');
      return 'failed';
    }
  } catch (err) {
    logger.error('email_failed', errorFields(err));
    return 'failed';
  }

  let res: Response;
  try {
    res = await fetch(testValue('TEST_BREVO_URL') || BREVO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'api-key': value('BREVO_API_KEY') },
      body: JSON.stringify({
        sender: parseSender(value('EMAIL_FROM')),
        to: [{ email: to }],
        subject: content.subject,
        htmlContent: content.html,
        textContent: content.text,
        tags: [content.tag],
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    logger.error('email_failed', errorFields(err));
    return (err as Error).name === 'TimeoutError' ? 'unknown' : 'failed';
  }
  if (res.ok) {
    await res.body?.cancel().catch(() => {});
    return 'sent';
  }
  // Brevo's short error code is safe to log. Its message is not, because it can repeat the address
  const { code } = (await res.json().catch(() => ({}))) as { code?: unknown };
  const reason = typeof code === 'string' ? code.replace(/[^\w -]/g, '').slice(0, 60) : undefined;
  logger.error('email_failed', { status: res.status, reason });
  if ([401, 402, 403, 429].includes(res.status) || /credits/i.test(reason ?? '')) pausedUntil = Date.now() + PAUSE_MS;
  await returnToAllowance().catch(() => {});
  return 'failed';
}

/** For a request that has to tell the person how it went. */
export function requireDelivered(delivery: Delivery): void {
  if (delivery === 'sent') return;
  throw new HttpError(
    502,
    delivery === 'unknown'
      ? 'We could not confirm that the email was sent. Please check your inbox, or try again in a minute.'
      : 'The email could not be sent. Please try again in a few minutes.',
  );
}

/** Refuses a second email within the waiting time. */
export function refuseWhileCooling(lastSentMs: number): void {
  const wait = Math.ceil((lastSentMs + COOLDOWN_MS - Date.now()) / 1000);
  if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before asking for another email.`, { retryAfter: wait });
}
