import type { AuthUser, UserRole } from '../types';

/** The kinds of sign-in. They can be open side by side. */
export type Audience = 'patient' | 'doctor' | 'admin' | 'family';

// Short-lived access tokens, in memory only. What keeps a person signed in is a cookie that scripts cannot read.
const tokens: Record<Audience, string | null> = { patient: null, doctor: null, admin: null, family: null };

export const setAuthToken = (token: string | null) => void (tokens.patient = token);
export const getAuthToken = () => tokens.patient;
export const setFamilyToken = (token: string | null) => void (tokens.family = token);
export const getFamilyToken = () => tokens.family;

const AUDIENCE: Record<UserRole, Audience> = { user: 'patient', doctor: 'doctor', super_admin: 'admin' };
/** The one account this browser is signed in with, or none. A family member's sign-in is separate. */
export function setAccount(account: { role: UserRole; token: string } | null) {
  for (const audience of Object.values(AUDIENCE)) tokens[audience] = null;
  if (account) tokens[AUDIENCE[account.role]] = account.token;
}

/** Removes the health data this app keeps in the browser: offline copies, queued actions, reminder history. */
export function clearDeviceData() {
  for (const key of Object.keys(localStorage)) {
    if (/^svayu/i.test(key)) localStorage.removeItem(key);
  }
}

// ---------- Signing out ----------
// Remembers a sign-out that could not reach the server, so that reopening the app does not sign the person in again
const PENDING_SIGN_OUT_KEY = 'app-sign-out-pending';
let signingOut: Promise<unknown> = Promise.resolve();

function setPendingSignOut(kinds: string[]) {
  try {
    if (kinds.length) localStorage.setItem(PENDING_SIGN_OUT_KEY, kinds.join(','));
    else localStorage.removeItem(PENDING_SIGN_OUT_KEY);
  } catch {
    // storage unavailable
  }
}
function pendingSignOuts(): string[] {
  try {
    return localStorage.getItem(PENDING_SIGN_OUT_KEY)?.split(',').filter(Boolean) ?? [];
  } catch {
    return [];
  }
}

async function sendSignOut(as: string, token: string | null = null) {
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ as }),
    keepalive: true,
  });
  // 401 means that it was over already
  if (res.ok || res.status === 401) setPendingSignOut(pendingSignOuts().filter((kind) => kind !== as));
  else throw new ApiError('Could not sign out', res.status);
}

/** Ends a session on the server too. It is forgotten here in any case, even without internet. */
export function endSession(as: Audience | 'all', token: string | null = null) {
  setPendingSignOut([...new Set([...pendingSignOuts(), as])]);
  signingOut = sendSignOut(as, token).catch(() => {});
}

async function finishSignOuts() {
  await signingOut;
  for (const as of pendingSignOuts()) await sendSignOut(as);
}

function signOut(audience: Audience) {
  const token = tokens[audience];
  tokens[audience] = null;
  if (token) endSession(audience, token);
}
export const signOutFamily = () => signOut('family');

/** Signing out of an account also ends any family session open in this browser. */
export function signOutEverything() {
  const token = tokens.patient ?? tokens.doctor ?? tokens.admin;
  for (const audience of Object.keys(tokens) as Audience[]) tokens[audience] = null;
  endSession('all', token);
}

export class ApiError extends Error {
  readonly status: number;
  /** Anything else the server said, such as that a code is needed. */
  readonly details: Record<string, unknown>;

  constructor(message: string, status: number, details: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/**
 * True when sending again later can work: no internet, a busy or restarting server, or an ended session.
 * Any other refusal is final, and the person has to be told.
 */
export function canRetryLater(err: unknown): boolean {
  return !(err instanceof ApiError) || err.status >= 500 || [401, 408, 409, 429].includes(err.status);
}

// Called when a session has ended on the server, e.g. after it expired
const onSessionEnded: Partial<Record<Audience, (() => void) | null>> = {};

export function setSessionEndedHandler(audience: Audience, handler: (() => void) | null) {
  onSessionEnded[audience] = handler;
}

// Health data cached on this device for offline use. Cleared on sign-out and when a
// different person signs in, so one user never sees or syncs another user's entries.
const LOCAL_HEALTH_KEYS = [
  'svayu_fired_notifs_v1',
  'svayu_reminders_cache_v1',
  'svayu_pending_actions_v1',
  'svayu_family_schedule_cache_v1',
  'svayu_family_ack_queue_v1',
];
const LOCAL_OWNER_KEY = 'svayu_local_data_owner_v1';

export function clearLocalHealthData() {
  try {
    for (const key of [...LOCAL_HEALTH_KEYS, LOCAL_OWNER_KEY]) localStorage.removeItem(key);
  } catch {
    // storage unavailable
  }
}

export function claimLocalHealthData(userId: string) {
  try {
    if (localStorage.getItem(LOCAL_OWNER_KEY) !== userId) clearLocalHealthData();
    localStorage.setItem(LOCAL_OWNER_KEY, userId);
  } catch {
    // storage unavailable
  }
}

// ---------- Staying signed in ----------
interface RestoredSession {
  token: string;
  user: AuthUser;
}

async function askForSessions(as?: Audience): Promise<Partial<Record<Audience, RestoredSession>>> {
  const res = await fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(as ? { as } : {}),
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) return {};
  if (!res.ok || !json.sessions) throw new ApiError(json.error || 'Could not reach the server', res.status);
  return json.sessions;
}

/** For when the page opens. Throws when the server could not be asked, which says nothing about being signed in. */
export async function restoreSessions() {
  await finishSignOuts();
  const sessions = await askForSessions();
  for (const audience of Object.keys(tokens) as Audience[]) tokens[audience] = sessions[audience]?.token ?? null;
  return sessions;
}

/** Whose token it is. Only for comparing: the server decides what a token allows. */
function personOf(token: string): string {
  try {
    const claims = JSON.parse(atob(token.split('.').at(-2)!.replace(/-/g, '+').replace(/_/g, '/')));
    return String(claims.memberId ?? claims.userId);
  } catch {
    return '';
  }
}

const renewing: Partial<Record<Audience, Promise<string | null>>> = {};

/** A new access token, or null when the person has to sign in again. Calls made together share one request. */
function renew(audience: Audience): Promise<string | null> {
  renewing[audience] ??= (async () => {
    const before = tokens[audience];
    const session = (await askForSessions(audience))[audience];
    // Signed out or signed in again in the meantime
    if (tokens[audience] !== before) return tokens[audience];
    // Someone else may have signed in from another tab. This tab must not go on under their name
    const same = session && before && personOf(session.token) === personOf(before);
    tokens[audience] = same ? session.token : null;
    if (!same) onSessionEnded[audience]?.();
    return tokens[audience];
  })().finally(() => {
    delete renewing[audience];
  });
  return renewing[audience];
}

// Here a 401 is about what was typed, not about a session
const SIGN_IN_PATHS = /^\/api\/(auth\/(login|register|forgot-password|reset-password)|family\/otp\/)/;

const NO_CONNECTION: Record<string, string> = {
  en: 'Could not connect to Svayu. Check your internet connection and try again.',
  gu: 'Svayu સાથે જોડાઈ શકાયું નહીં. તમારું ઇન્ટરનેટ તપાસીને ફરી પ્રયાસ કરો.',
  hi: 'Svayu से जुड़ नहीं सके। अपना इंटरनेट जाँचकर फिर कोशिश करें।',
};

/** AI requests name their language, so a lost connection can be explained in it instead of in the browser's words. */
async function send(path: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(path, options);
  } catch (err) {
    if (!(err instanceof TypeError) || !path.startsWith('/api/ai/') || typeof options.body !== 'string') throw err;
    throw new Error(NO_CONNECTION[JSON.parse(options.body).language] ?? NO_CONNECTION.en);
  }
}

/** Sends a request as the signed-in person. An access token that has expired is renewed, and the request sent again. */
export async function authorizedFetch(path: string, options: RequestInit = {}, audience: Audience = 'patient'): Promise<Response> {
  const signingIn = SIGN_IN_PATHS.test(path);
  // The answer to a sign-out removes the cookie, which must not be the new one
  if (signingIn) await finishSignOuts();
  const token = signingIn ? null : tokens[audience];
  const sendWith = (withToken: string | null) => {
    const headers = new Headers(options.headers);
    if (withToken) headers.set('Authorization', `Bearer ${withToken}`);
    return send(path, { ...options, headers });
  };
  const res = await sendWith(token);
  if (res.status !== 401 || !token) return res;
  // Another request may have renewed it already
  const next = tokens[audience] !== token ? tokens[audience] : await renew(audience);
  return next && personOf(next) === personOf(token) ? sendWith(next) : res;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  useAdminToken = false,
  useFamilyToken = false
): Promise<T> {
  return requestJson<T>(path, options, useAdminToken ? 'admin' : useFamilyToken && tokens.family ? 'family' : 'patient');
}

/** A file of the signed-in patient, such as their photo or an export. */
export async function fetchFile(path: string): Promise<Blob> {
  const res = await authorizedFetch(path);
  if (res.ok) return res.blob();
  const { error } = await res.json().catch(() => ({ error: '' }));
  throw new ApiError(error || `Request failed (${res.status})`, res.status);
}

export function doctorFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  return requestJson<T>(path, options, 'doctor');
}

async function requestJson<T>(path: string, options: RequestInit, audience: Audience): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  const res = await authorizedFetch(path, { ...options, headers }, audience);
  const text = await res.text();
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: 'Invalid server response' };
  }
  if (!res.ok) {
    const errMsg =
      typeof json === 'object' && json !== null && 'error' in json
        ? String((json as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(errMsg, res.status, json as Record<string, unknown>);
  }
  return json as T;
}

export function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        base64: String(reader.result || ''),
        mimeType: file.type || 'application/octet-stream',
      });
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}
