/**
 * Centralized server-only security configuration for Svayu.
 * Never import this file from frontend code (src/).
 */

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
      error: 'SMS provider is not configured on the server. Using preview OTP mode.',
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
