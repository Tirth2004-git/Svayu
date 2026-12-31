export type FailureCategory =
  | 'quota'
  | 'billing'
  | 'invalid_key'
  | 'permission'
  | 'model_unavailable'
  | 'server_error'
  | 'network'
  | 'timeout'
  | 'request_refused'
  | 'unknown';

export interface Failure {
  category: FailureCategory;
  status?: number;
  /** How long Google asked us to wait. Missing when it did not say. */
  retryAfterMs?: number;
  /** Google's own codes, such as UNAVAILABLE. Never its text. */
  providerCode?: string;
  quotaId?: string;
}

// Only words of these kinds are kept, because the rest of an error can quote a patient
const RPC_CODE = /"status"\s*:\s*"(INVALID_ARGUMENT|FAILED_PRECONDITION|OUT_OF_RANGE|UNAUTHENTICATED|PERMISSION_DENIED|NOT_FOUND|ABORTED|ALREADY_EXISTS|RESOURCE_EXHAUSTED|CANCELLED|DATA_LOSS|UNKNOWN|INTERNAL|UNIMPLEMENTED|UNAVAILABLE|DEADLINE_EXCEEDED)"/;
const QUOTA_ID = /"quotaId"\s*:\s*"([A-Za-z]{5,80}(?:-[A-Za-z]{1,30})?)"/;

const SECOND = 1000;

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
  const failure = (category: FailureCategory): Failure => ({
    category,
    status,
    retryAfterMs: status === 429 || status >= 500 ? requestedWait(headers, body) : undefined,
    providerCode: RPC_CODE.exec(body)?.[1],
    quotaId: QUOTA_ID.exec(body)?.[1],
  });

  // Prepaid credit that ran out, or a spending cap. Waiting does not help: somebody has to change the billing
  if (status === 402 || (status === 429 && /prepa(y|id)|credits?\b|spend(ing)? cap/i.test(body))) return failure('billing');
  if (status === 429) return failure('quota');
  if (status === 401 || /API_KEY_INVALID|API key (not valid|expired)|reported as leaked/i.test(body)) return failure('invalid_key');
  if (status === 404 || (status === 400 && /\bmodels?\/[\w.-]+ is not (found|supported)/i.test(body))) return failure('model_unavailable');
  if (status < 500 && /BILLING_DISABLED|billing|CONSUMER_SUSPENDED|SERVICE_DISABLED|FAILED_PRECONDITION/i.test(body)) {
    return failure('billing');
  }
  if (status === 403) return failure('permission');
  if (status === 408 || status === 504) return failure('timeout');
  if (status >= 500) return failure('server_error');
  return failure('request_refused');
}
