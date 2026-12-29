/** Six-digit codes from an authenticator app (TOTP, RFC 6238), with one-time recovery codes. */
import crypto from 'crypto';
import type { TwoFactor, UserAccount } from '../types.ts';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_MS = 30_000;

export function newSecret(): string {
  return [...crypto.randomBytes(32)].map((byte) => ALPHABET[byte % 32]).join('');
}

function decode(secret: string): Buffer {
  const bits = [...secret].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = crypto.createHmac('sha1', decode(secret)).update(counter).digest();
  const at = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export const stepNow = () => Math.floor(Date.now() / STEP_MS);

/** The step a code belongs to, or null. A clock may be half a minute off, and no code works twice. */
export function matchingStep(secret: string, code: string, lastStep = 0): number | null {
  const now = stepNow();
  for (const step of [now, now - 1, now + 1]) {
    if (step > lastStep && crypto.timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code.padEnd(6).slice(0, 6)))) {
      return step;
    }
  }
  return null;
}

const hashOf = (code: string) => crypto.createHash('sha256').update(code).digest('hex');

export function newRecoveryCodes(): { codes: string[]; hashes: string[] } {
  const codes = Array.from({ length: 8 }, () => {
    const text = newSecret().slice(0, 10);
    return `${text.slice(0, 5)}-${text.slice(5)}`;
  });
  return { codes, hashes: codes.map(hashOf) };
}

export const twoFactorOn = (user: UserAccount): boolean => Boolean(user.twoFactor?.enabledAt);

/** Checks a code from the app or a recovery code, and uses it up. Save the user afterwards. */
export function useCode(user: UserAccount, given: string): boolean {
  const settings = user.twoFactor as TwoFactor;
  const code = given.trim().toUpperCase().replace(/\s/g, '');
  if (/^\d{6}$/.test(code)) {
    const step = matchingStep(settings.secret, code, settings.lastStep);
    if (step !== null) user.twoFactor = { ...settings, lastStep: step };
    return step !== null;
  }
  const hash = hashOf(code);
  if (!settings.recoveryHashes.includes(hash)) return false;
  user.twoFactor = { ...settings, recoveryHashes: settings.recoveryHashes.filter((h) => h !== hash) };
  return true;
}
