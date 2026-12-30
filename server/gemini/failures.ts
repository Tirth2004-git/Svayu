export type FailureCategory =
  | 'rate_limited'
  | 'project_quota'
  | 'project_blocked'
  | 'invalid_key'
  | 'permission'
  | 'server_error'
  | 'network'
  | 'timeout'
  | 'request_refused'
  | 'unknown';

export interface Failure {
  category: FailureCategory;
  status?: number;
  /** How long Google asked us to wait. */
  retryAfterMs?: number;
  /** A daily or paid allowance, which does not come back within minutes. */
  longLasting?: boolean;
  /** Google's own codes, such as UNAVAILABLE. Never its text. */
  providerCode?: string;
  quotaId?: string;
}

const MEANING: Record<FailureCategory, string> = {
  rate_limited: 'Rate limit, with no quota named',
  project_quota: 'The quota of the Google project is used up',
  project_blocked: 'Billing or access of the Google project is blocked',
  invalid_key: 'The key is invalid, expired or revoked',
  permission: 'The key may not use this model or service',
  server_error: 'Google had a temporary problem',
  network: 'Google could not be reached',
  timeout: 'No answer in time',
  request_refused: 'Google refused the request itself',
  unknown: 'Unexpected error',
};
/** For logs and saved records. */
export const describeFailure = ({ category, quotaId }: Failure) => MEANING[category] + (quotaId ? ` (${quotaId})` : '');

// Only words of these kinds are kept, because the rest of an error can quote a patient
const RPC_CODE = /"status"\s*:\s*"(INVALID_ARGUMENT|FAILED_PRECONDITION|OUT_OF_RANGE|UNAUTHENTICATED|PERMISSION_DENIED|NOT_FOUND|ABORTED|ALREADY_EXISTS|RESOURCE_EXHAUSTED|CANCELLED|DATA_LOSS|UNKNOWN|INTERNAL|UNIMPLEMENTED|UNAVAILABLE|DEADLINE_EXCEEDED)"/;
const QUOTA_ID = /"quotaId"\s*:\s*"([A-Za-z]{5,80}(?:-[A-Za-z]{1,30})?)"/;

export type KeyStateName = 'AVAILABLE' | 'RATE_LIMITED' | 'TEMPORARILY_UNAVAILABLE' | 'INVALID' | 'DISABLED';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const LONGEST_WAIT = 24 * HOUR;
/** In practice for ever: a corrected key is a new key, with a record of its own. A restart also tries it again. */
const UNTIL_CORRECTED = 365 * 24 * HOUR;

/**
 * What a failure means for the key: its state, and the first and longest cooldown.
 * Failures that say nothing about the key (a refused request, an unknown error) are not listed.
 */
export const KEY_EFFECTS: Partial<Record<FailureCategory, { state: KeyStateName; first: number; longest: number }>> = {
  rate_limited: { state: 'RATE_LIMITED', first: 15 * SECOND, longest: 10 * MINUTE },
  server_error: { state: 'TEMPORARILY_UNAVAILABLE', first: SECOND, longest: MINUTE },
  network: { state: 'TEMPORARILY_UNAVAILABLE', first: SECOND, longest: MINUTE },
  timeout: { state: 'TEMPORARILY_UNAVAILABLE', first: SECOND, longest: MINUTE },
  invalid_key: { state: 'INVALID', first: UNTIL_CORRECTED, longest: UNTIL_CORRECTED },
  // Tried again now and then, because access can be given in Google's console
  permission: { state: 'DISABLED', first: HOUR, longest: 6 * HOUR },
};

/** What a limit of the whole Google project means. Changing keys does not help, and must not be tried. */
export function projectEffect(failure: Failure) {
  const long = failure.category === 'project_blocked' || failure.longLasting;
  return {
    state: (failure.category === 'project_blocked' ? 'DISABLED' : 'RATE_LIMITED') as KeyStateName,
    first: long ? 15 * MINUTE : 30 * SECOND,
    longest: HOUR,
  };
}

/** Doubles with each failure in a row. Never shorter than Google asked for. */
export function cooldownMs(effect: { first: number; longest: number }, failuresInARow: number, retryAfterMs = 0) {
  const backoff = Math.min(effect.longest, effect.first * 2 ** (failuresInARow - 1));
  return Math.round(Math.max(backoff, Math.min(retryAfterMs, LONGEST_WAIT)) * (1 + Math.random() * 0.25));
}

function requestedWait(headers: unknown, body: string): number | undefined {
  const header = (name: string) => (headers instanceof Headers ? headers.get(name) : null);
  const ms = Number(header('retry-after-ms') || NaN);
  if (ms >= 0) return ms;
  const after = header('retry-after');
  if (after) {
    const wait = Number.isFinite(Number(after)) ? Number(after) * SECOND : Date.parse(after) - Date.now();
    if (wait >= 0) return wait;
  }
  const seconds = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(body)?.[1] ?? /retry in ([\d.]+)\s*s/i.exec(body)?.[1];
  return seconds ? Number(seconds) * SECOND : undefined;
}

/** Sorts an error from the Gemini SDK. The error's own text can quote a patient, so it stays in here. */
export function classifyFailure(err: unknown): Failure {
  if (!(err instanceof Error)) return { category: 'unknown' };
  const { status: code, statusCode, headers, error, name, message } = err as Error & Record<string, unknown>;
  const status = typeof code === 'number' ? code : typeof statusCode === 'number' ? statusCode : undefined;
  if (status === undefined) {
    if (/Timeout/i.test(name as string)) return { category: 'timeout' };
    return { category: /Connection/i.test(name as string) || message === 'fetch failed' ? 'network' : 'unknown' };
  }

  const body = `${message} ${JSON.stringify(error ?? '')}`;
  const failure = (category: FailureCategory, more: Partial<Failure> = {}): Failure => ({
    category,
    status,
    providerCode: RPC_CODE.exec(body)?.[1],
    quotaId: QUOTA_ID.exec(body)?.[1],
    ...more,
  });

  if (status === 429) {
    const retryAfterMs = requestedWait(headers, body);
    const longLasting = /per ?day|daily|prepay|credits?\b|spend(ing)? (cap|limit)/i.test(body);
    // Google names the quota that ran out. Its quotas belong to a project, whichever key was used
    const ofProject = longLasting || /per ?project|exceeded your current quota|QuotaFailure/i.test(body);
    return failure(ofProject ? 'project_quota' : 'rate_limited', { retryAfterMs, longLasting });
  }
  if (status === 401 || /API_KEY_INVALID|API key (not valid|expired)|reported as leaked/i.test(body)) {
    return failure('invalid_key');
  }
  if (status === 402 || /BILLING_DISABLED|billing|CONSUMER_SUSPENDED|SERVICE_DISABLED|FAILED_PRECONDITION/i.test(body)) {
    if (status < 500) return failure('project_blocked');
  }
  if (status === 403) return failure('permission');
  if (status === 408 || status === 504) return failure('timeout', { retryAfterMs: requestedWait(headers, body) });
  if (status >= 500) return failure('server_error', { retryAfterMs: requestedWait(headers, body) });
  return failure('request_refused');
}
