/**
 * Centralized server-only security configuration for Svayu.
 * Never import this file from frontend code (src/).
 */

import { isCloudinaryConfigured } from './cloudinary/config.ts';
import { geminiKeys, geminiSettingErrors, TEXT_MODEL } from './gemini/config.ts';

/** Reads "Svayu <hello@example.com>" or a plain address. */
export function parseSender(from: string): { name: string; email: string } | null {
  const [, name, address] = /^"?([^"<>]*?)"?\s*<([^<>\s]+)>$/.exec(from.trim()) ?? ['', '', from.trim()];
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) return null;
  return { name: name.trim() || 'Svayu', email: address };
}

/** Checked before the server starts. Messages name the setting and never repeat its value. */
export function checkEnvironment(): { errors: string[]; warnings: string[] } {
  const value = (name: string) => process.env[name]?.trim() || '';
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!value('MONGO_URL')) errors.push('MONGO_URL is missing. Use the connection string from MongoDB Atlas.');
  else if (!/^mongodb(\+srv)?:\/\//.test(value('MONGO_URL'))) {
    errors.push('MONGO_URL must start with mongodb:// or mongodb+srv://.');
  }
  for (const name of ['SESSION_SECRET', 'HEALTH_DATA_ENCRYPTION_KEY']) {
    if (value(name).length < 16) errors.push(`${name} is missing or shorter than 16 characters.`);
  }
  const port = value('PORT');
  if (port && !(Number.isInteger(Number(port)) && Number(port) > 0 && Number(port) < 65_536)) {
    errors.push('PORT must be a number between 1 and 65535.');
  }
  if (value('APP_URL') && !URL.canParse(value('APP_URL'))) errors.push('APP_URL must be a full address, such as https://example.com.');
  if (value('CLOUDINARY_URL') && !isCloudinaryConfigured()) {
    errors.push('CLOUDINARY_URL must look like cloudinary://key:secret@cloud-name.');
  }

  if (!value('CLOUDINARY_URL')) warnings.push('CLOUDINARY_URL is not set: original report and prescription files are not stored.');
  errors.push(...geminiSettingErrors());
  if (geminiKeys(TEXT_MODEL).length === 0) {
    warnings.push('No Gemini key (GEMINI_API_KEY1 to GEMINI_API_KEY6) is set: AI features are switched off.');
  }
  if (value('ADMIN_PASSCODE') && value('ADMIN_PASSCODE').length < 12) {
    const note = 'ADMIN_PASSCODE is shorter than 12 characters.';
    if (process.env.NODE_ENV === 'production') errors.push(note);
    else warnings.push(`${note} The server will not start with it in production.`);
  }
  if (!value('EMAIL_PROVIDER')) {
    warnings.push('EMAIL_PROVIDER is not set: new accounts are not asked to verify their email address, and forgotten passwords cannot be reset.');
  } else if (value('EMAIL_PROVIDER').toLowerCase() !== 'brevo') {
    errors.push('EMAIL_PROVIDER must be brevo, or empty.');
  } else {
    const production = process.env.NODE_ENV === 'production';
    const missing = ['BREVO_API_KEY', 'EMAIL_FROM', 'APP_URL'].filter((name) => !value(name));
    if (missing.length > 0) {
      const note = `${missing.join(', ')} missing: no email can be sent, so nobody can create an account.`;
      (production ? errors : warnings).push(note);
    }
    if (value('BREVO_API_KEY').startsWith('xsmtpsib-')) {
      const note = 'BREVO_API_KEY holds an SMTP key, which Brevo refuses here. Create an API key (it starts with xkeysib-) under SMTP & API, API keys.';
      (production ? errors : warnings).push(note);
    }
    if (value('EMAIL_FROM') && !parseSender(value('EMAIL_FROM'))) {
      errors.push('EMAIL_FROM must be an address, such as Svayu <hello@example.com>.');
    }
    if (production && value('APP_URL') && !value('APP_URL').startsWith('https://')) {
      errors.push('APP_URL must start with https:// in production, because password reset links use it.');
    }
  }
  if (value('TEST_ADMIN_EMAIL') || value('TEST_ADMIN_PASSWORD_HASH')) {
    warnings.push(
      process.env.NODE_ENV === 'production'
        ? 'TEST_ADMIN_ settings are ignored in production. Remove them.'
        : 'A temporary test admin is switched on for this computer. Remove it before launch.',
    );
  }
  if (!value('ADMIN_PASSCODE') && process.env.NODE_ENV === 'production') {
    warnings.push('ADMIN_PASSCODE is not set: the admin panel cannot be opened.');
  }
  return { errors, warnings };
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/,
  /^0\.0\.0\.0$/,
];

export interface SmsDeliveryResult {
  sent: boolean;
  configured: boolean;
  error?: string;
}

export function isValidSmsWebhookUrl(rawUrl: string): { ok: boolean; host?: string; reason?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return { ok: false, reason: 'SMS provider URL must use HTTPS.' };
    }
    if (PRIVATE_HOST_PATTERNS.some((re) => re.test(parsed.hostname))) {
      return { ok: false, reason: 'SMS provider URL cannot target a private or loopback host.' };
    }
    return { ok: true, host: parsed.hostname };
  } catch {
    return { ok: false, reason: 'SMS provider URL is invalid.' };
  }
}

export function getServerSecurityStatus() {
  const encKey = process.env.HEALTH_DATA_ENCRYPTION_KEY?.trim() || '';
  const smsUrl = process.env.SMS_PROVIDER_URL?.trim() || '';
  const smsKey = process.env.SMS_API_KEY?.trim() || '';
  const senderId = process.env.SMS_SENDER_ID?.trim() || '';

  const encryptionConfigured = encKey.length >= 16;
  const urlCheck = smsUrl ? isValidSmsWebhookUrl(smsUrl) : { ok: false, reason: 'Missing SMS provider URL' };
  const smsConfigured = Boolean(urlCheck.ok && smsKey.length >= 8);

  return {
    encryptionConfigured,
    encryptionWarning: encryptionConfigured
      ? undefined
      : 'Health data encryption secret is not configured on the server yet.',
    smsConfigured,
    smsHostMasked: urlCheck.ok ? urlCheck.host : undefined,
    smsSenderConfigured: senderId.length > 0,
    smsWarning: smsConfigured
      ? undefined
      : smsUrl && !urlCheck.ok
        ? urlCheck.reason
        : 'SMS provider credentials are not configured on the server yet.',
  };
}

export async function sendSmsWebhook(phoneE164: string, message: string): Promise<SmsDeliveryResult> {
  const smsUrl = process.env.SMS_PROVIDER_URL?.trim() || '';
  const smsKey = process.env.SMS_API_KEY?.trim() || '';
  const senderId = process.env.SMS_SENDER_ID?.trim() || 'SVAYU';

  if (!smsUrl || !smsKey) {
    return {
      sent: false,
      configured: false,
      error: 'SMS is not set up on the server, so the code could not be sent.',
    };
  }

  const check = isValidSmsWebhookUrl(smsUrl);
  if (!check.ok) {
    return {
      sent: false,
      configured: false,
      error: check.reason || 'Invalid SMS provider configuration.',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(smsUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${smsKey}`,
      },
      body: JSON.stringify({
        to: phoneE164,
        from: senderId,
        message,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        sent: false,
        configured: true,
        error: `SMS provider rejected the request (HTTP ${res.status}). Check your SMS credentials or balance.`,
      };
    }

    return { sent: true, configured: true };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      sent: false,
      configured: true,
      error: isAbort
        ? 'SMS provider timed out after 8 seconds. Please retry.'
        : 'Could not reach the SMS provider. Check server network access.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Sends a one-time code by SMS. The code never goes back to the caller of the API.
 * For local development only, OTP_LOG_TO_CONSOLE=true prints codes to the server console
 * when SMS is unavailable; it is ignored when NODE_ENV=production.
 */
export async function deliverOtp(phoneE164: string, message: string): Promise<SmsDeliveryResult> {
  const result = await sendSmsWebhook(phoneE164, message);
  if (!result.sent && otpConsoleLogEnabled()) {
    console.log(`[Svayu dev OTP] ${message}`);
  }
  return result;
}

export function otpConsoleLogEnabled(): boolean {
  return process.env.OTP_LOG_TO_CONSOLE === 'true' && process.env.NODE_ENV !== 'production';
}
