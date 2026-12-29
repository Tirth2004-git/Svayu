// In-memory session token store (never stored in localStorage/sessionStorage)
let authToken: string | null = null;
let adminToken: string | null = null;
let familyToken: string | null = null;
let doctorToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken() {
  return authToken;
}

export function setAdminToken(token: string | null) {
  adminToken = token;
}

export function getAdminToken() {
  return adminToken;
}

export function setFamilyToken(token: string | null) {
  familyToken = token;
}

export function getFamilyToken() {
  return familyToken;
}

/** Removes the health data this app keeps in the browser: offline copies, queued actions, reminder history. */
export function clearDeviceData() {
  for (const key of Object.keys(localStorage)) {
    if (/^svayu/i.test(key)) localStorage.removeItem(key);
  }
}

export function setDoctorToken(token: string | null) {
  doctorToken = token;
}

export function getDoctorToken() {
  return doctorToken;
}

/** Ends a session on the server too. It is forgotten here in any case, even without internet. */
function endSession(path: string, token: string | null) {
  if (!token) return;
  fetch(path, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => {});
}

export function signOutFamily() {
  endSession('/api/family/logout', familyToken);
  familyToken = null;
}

export function signOutDoctor() {
  endSession('/api/auth/logout', doctorToken);
  doctorToken = null;
}

export function signOutAdmin() {
  endSession('/api/admin/logout', adminToken);
  adminToken = null;
}

/** The patient's sign-out button also ends any family, doctor or admin session open in this tab. */
export function signOutEverything() {
  endSession('/api/auth/logout', authToken);
  authToken = null;
  signOutFamily();
  signOutDoctor();
  signOutAdmin();
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Anything else the server said, such as that a code is needed. */
    readonly details: Record<string, unknown> = {}
  ) {
    super(message);
  }
}

/**
 * True when sending again later can work: no internet, a busy or restarting server, or an ended session.
 * Any other refusal is final, and the person has to be told.
 */
export function canRetryLater(err: unknown): boolean {
  return !(err instanceof ApiError) || err.status >= 500 || [401, 408, 409, 429].includes(err.status);
}

// Called when the server rejects the patient session, e.g. after it expires
let onPatientSessionExpired: (() => void) | null = null;

export function setPatientSessionExpiredHandler(handler: (() => void) | null) {
  onPatientSessionExpired = handler;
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

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  useAdminToken = false,
  useFamilyToken = false
): Promise<T> {
  const activeToken = useAdminToken ? adminToken : useFamilyToken ? familyToken || authToken : authToken;
  return requestJson<T>(path, options, activeToken);
}

/** A file of the signed-in patient, such as their photo or an export. */
export async function fetchFile(path: string): Promise<Blob> {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${authToken}` } });
  if (res.ok) return res.blob();
  const { error } = await res.json().catch(() => ({ error: '' }));
  throw new ApiError(error || `Request failed (${res.status})`, res.status);
}

export function doctorFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  return requestJson<T>(path, options, doctorToken);
}

async function requestJson<T>(path: string, options: RequestInit, activeToken: string | null): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }
  const res = await fetch(path, { ...options, headers });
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
    if (res.status === 401 && activeToken && activeToken === authToken) onPatientSessionExpired?.();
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
