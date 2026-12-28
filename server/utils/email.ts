import { errorFields, logger } from './logger.ts';

const value = (name: string) => process.env[name]?.trim() || '';

/** EMAIL_PROVIDER_URL takes { from, to, subject, text } as JSON with a bearer key, as Resend's /emails does. */
export const emailConfigured = () =>
  Boolean(value('EMAIL_PROVIDER_URL') && value('EMAIL_API_KEY') && value('EMAIL_FROM'));

/** Never throws, and never logs the address or the message. */
export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  try {
    const res = await fetch(value('EMAIL_PROVIDER_URL'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${value('EMAIL_API_KEY')}` },
      body: JSON.stringify({ from: value('EMAIL_FROM'), to, subject, text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) logger.error('email_failed', { status: res.status });
  } catch (err) {
    logger.error('email_failed', errorFields(err));
  }
}
