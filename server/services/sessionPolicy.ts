/** How long people stay signed in. Every length can be changed in .env, such as 15m, 12h or 30d. */
export type Audience = 'patient' | 'doctor' | 'admin' | 'family';
export const AUDIENCES: Audience[] = ['patient', 'doctor', 'admin', 'family'];

const UNITS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
const USUAL = {
  ACCESS_TOKEN_EXPIRES_IN: '15m',
  USER_SESSION_EXPIRES_IN: '30d',
  USER_SESSION_IDLE_TIMEOUT: '7d',
  ADMIN_SESSION_EXPIRES_IN: '12h',
  ADMIN_SESSION_IDLE_TIMEOUT: '30m',
};
type Setting = keyof typeof USUAL;
const LONGEST_MS = 365 * UNITS.d;

/** Without "Remember me" the cookie ends with the browser. This ends the session itself, should the browser stay open. */
const NOT_REMEMBERED_MS = UNITS.d;

function parse(text: string): number | null {
  const [, amount, unit] = /^(\d+)\s*([smhd])$/i.exec(text.trim()) ?? [];
  const ms = Number(amount) * UNITS[unit?.toLowerCase()];
  return ms > 0 && ms <= LONGEST_MS ? ms : null;
}
const setting = (name: Setting) => parse(process.env[name]?.trim() || USUAL[name]);
const duration = (name: Setting) => setting(name) ?? parse(USUAL[name])!;

export const accessTokenMs = () => duration('ACCESS_TOKEN_EXPIRES_IN');

/** `totalMs` counts from signing in and is never extended. `idleMs` counts from the last use. */
export function sessionLimits(audience: Audience, remember = true): { totalMs: number; idleMs: number } {
  const who = audience === 'admin' ? 'ADMIN' : 'USER';
  const totalMs = duration(`${who}_SESSION_EXPIRES_IN`);
  return { totalMs: remember ? totalMs : Math.min(totalMs, NOT_REMEMBERED_MS), idleMs: duration(`${who}_SESSION_IDLE_TIMEOUT`) };
}

/** For the check when the server starts. */
export const sessionSettingErrors = () =>
  (Object.keys(USUAL) as Setting[])
    .filter((name) => setting(name) === null)
    .map((name) => `${name} must be a length of time up to 365d, such as ${USUAL[name]}.`);
