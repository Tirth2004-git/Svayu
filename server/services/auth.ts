import crypto from 'crypto';
import { promisify } from 'util';
import type { UserAccount, UserRole } from '../types.ts';

const scrypt = promisify(crypto.scrypt) as (
  password: string,
  salt: string,
  length: number,
  options?: crypto.ScryptOptions,
) => Promise<Buffer>;
/** Marks hashes made with the current, slower settings. Hashes without it are older and still accepted. */
const CURRENT = 'v2:';
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const SESSION_MS = 24 * 60 * 60 * 1000;

export interface SessionClaims {
  userId: string;
  role: UserRole;
  /** Must equal the account's own number. Older tokens have none, which counts as 0. */
  sessionVersion: number;
  /** Admin only: which passcode the session was opened with. */
  passcodeMark?: string;
  /** The entry in the list of signed-in devices. */
  sessionId?: string;
  exp: number;
}

// ---------- Passwords ----------
export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = crypto.randomBytes(16).toString('hex');
  return { hash: CURRENT + (await scrypt(password, salt, 64, COST)).toString('hex'), salt };
}

export async function verifyPassword(password: string, hash: string, salt: string): Promise<boolean> {
  const current = hash.startsWith(CURRENT);
  const derived = await scrypt(password, salt, 64, current ? COST : undefined);
  const stored = Buffer.from(current ? hash.slice(CURRENT.length) : hash, 'hex');
  return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
}

/** True for a hash made with older settings, which is replaced at the next sign-in. */
export const needsNewHash = (hash: string) => !hash.startsWith(CURRENT);

const NO_ACCOUNT = { passwordHash: CURRENT + '0'.repeat(128), passwordSalt: '0'.repeat(32) };

/** Takes as long for an unknown email as for a wrong password, so timing does not reveal who has an account. */
export async function passwordMatches(user: UserAccount | undefined, password: string): Promise<boolean> {
  const { passwordHash, passwordSalt } = user ?? NO_ACCOUNT;
  return (await verifyPassword(password, passwordHash, passwordSalt)) && Boolean(user);
}

export function sameSecret(a: string, b: string): boolean {
  const digest = (value: string) => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

// ---------- Session tokens ----------
/** Checked at startup, so a missing secret can never fall back to something guessable. */
function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) throw new Error('SESSION_SECRET is not set.');
  return secret;
}

export function signBody(body: string): string {
  return crypto.createHmac('sha256', sessionSecret()).update(body).digest('base64url');
}

export function signatureMatches(body: string, signature: string): boolean {
  const given = Buffer.from(signature);
  const expected = Buffer.from(signBody(body));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

export function signToken(claims: Omit<SessionClaims, 'exp'>): string {
  const body = Buffer.from(JSON.stringify({ ...claims, exp: Date.now() + SESSION_MS })).toString('base64url');
  return `${body}.${signBody(body)}`;
}

/** Checks the signature and expiry only. middleware/auth.ts also checks that the account still exists. */
export function verifyToken(token: string): SessionClaims | null {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined || !signatureMatches(body, signature)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return {
      userId: String(parsed.userId),
      role: parsed.role as UserRole,
      sessionVersion: Number(parsed.sessionVersion ?? 0),
      passcodeMark: parsed.passcodeMark ? String(parsed.passcodeMark) : undefined,
      sessionId: parsed.sessionId ? String(parsed.sessionId) : undefined,
      exp: Number(parsed.exp),
    };
  } catch {
    return null;
  }
}

// ---------- Password reset links ----------
export const RESET_MS = 30 * 60_000;

/** Names the account's session version, which a reset raises. So one link works once. */
export function signResetToken(userId: string, sessionVersion: number): string {
  const body = Buffer.from(JSON.stringify({ userId, sessionVersion, exp: Date.now() + RESET_MS })).toString('base64url');
  return `${body}.${signBody(`reset:${body}`)}`;
}

export function verifyResetToken(token: string): { userId: string; sessionVersion: number } | null {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined || !signatureMatches(`reset:${body}`, signature)) return null;
  const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  return parsed.exp > Date.now() ? { userId: parsed.userId, sessionVersion: parsed.sessionVersion } : null;
}
