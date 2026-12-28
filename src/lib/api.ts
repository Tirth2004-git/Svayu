// In-memory session token store (never stored in localStorage/sessionStorage)
let authToken: string | null = null;
let adminToken: string | null = null;
let familyToken: string | null = null;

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

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  useAdminToken = false,
  useFamilyToken = false
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  const activeToken = useAdminToken ? adminToken : useFamilyToken ? familyToken || authToken : authToken;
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
    throw new Error(errMsg);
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
