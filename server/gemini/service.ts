import { GoogleGenAI, type Interactions } from '@google/genai';
import { errorFields, logger } from '../utils/logger.ts';
import { currentRequestId } from '../utils/requestContext.ts';
import { type GeminiKey, geminiKeys, geminiSettings, SPEECH_MODEL, TEXT_MODEL } from './config.ts';
import { classifyFailure, type Failure, type FailureCategory, KEY_EFFECTS, projectEffect } from './failures.ts';
import * as health from './keyHealth.ts';

export { SPEECH_MODEL, TEXT_MODEL } from './config.ts';

type GeminiRequest = Interactions.InteractionCreateParams.CreateModelInteractionParamsNonStreaming & { model: string };

/** No key can answer now. It carries no text from Google, which could quote a patient. */
export class AiUnavailableError extends Error {
  reason: FailureCategory | 'not_configured' | 'busy';
  retryAfterMs?: number;

  constructor(reason: AiUnavailableError['reason'], retryAfterMs?: number) {
    super(`The AI service is unavailable: ${reason}`);
    this.name = 'AiUnavailableError';
    this.reason = reason;
    this.retryAfterMs = retryAfterMs;
  }
}

/** How long a request may wait for a key that is about to be free. */
const LONGEST_KEY_WAIT_MS = 5000;
/** Less time than this is not enough for an answer. */
const SHORTEST_ATTEMPT_MS = 500;
/** Long answers, such as a weekly plan, and files that have to be read. */
const SLOW_FACTOR = 3;

const TRY_ANOTHER_KEY = new Set<FailureCategory>([
  'rate_limited',
  'server_error',
  'network',
  'timeout',
  'invalid_key',
  'permission',
]);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const clients = new Map<string, GoogleGenAI>();

function clientFor(key: GeminiKey): GoogleGenAI {
  let client = clients.get(key.id);
  if (!client) {
    client = new GoogleGenAI({
      apiKey: key.secret,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    clients.set(key.id, client);
  }
  return client;
}

/** Bookkeeping must not cost the patient an answer that has already arrived. */
async function record<T>(work: Promise<T>): Promise<T | undefined> {
  try {
    return await work;
  } catch (err) {
    logger.warn('ai_key_state_not_saved', { requestId: currentRequestId(), ...errorFields(err) });
    return undefined;
  }
}

/**
 * Every Gemini request goes through here. It chooses a key, and after a temporary failure tries another one
 * within the retry limit and one deadline. It only asks Google and returns the answer: callers save records
 * and send notifications after it has returned, so a retry can never repeat those.
 */
export async function askGemini(request: GeminiRequest, { slow = false } = {}) {
  const { model } = request;
  const keys = geminiKeys(model);
  if (keys.length === 0) throw new AiUnavailableError('not_configured');
  const { maxRetries, timeoutMs } = geminiSettings();
  const attemptMs = slow ? timeoutMs * SLOW_FACTOR : timeoutMs;
  const allowedMs = slow ? attemptMs : attemptMs * 2;
  const deadline = Date.now() + allowedMs;

  const project = await enterProject(model, allowedMs);
  let projectSettled = false;
  let last: Failure | undefined;
  try {
    for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
      const chosen = await waitForKey(keys, model, deadline, attemptMs);
      if (!chosen) break;
      const { key, lease } = chosen;
      const startedAt = Date.now();
      const log = (outcome: string, more: Parameters<typeof logger.info>[1] = {}) => {
        const fields = { requestId: currentRequestId(), model, key: key.alias, attempt, outcome, ms: Date.now() - startedAt, ...more };
        if (outcome === 'answered') logger.info('ai_attempt', fields);
        else logger.warn('ai_attempt', fields);
      };

      try {
        const answer = await clientFor(key).interactions.create(request, {
          timeout: Math.min(attemptMs, deadline - startedAt),
          maxRetries: 0, // Retries are counted here only, not by the SDK as well
        });
        if (answer.status === 'failed') throw Object.assign(new Error('The interaction failed'), { status: 500 });
        log('answered', { status: 200 });
        await record(health.markSuccess(lease));
        if (project) {
          await record(health.markSuccess(project));
          projectSettled = true;
        }
        return answer;
      } catch (err) {
        let failure = classifyFailure(err);
        // Two keys refused in a row share a limit. Going through the others would only be working around it
        if (failure.category === 'rate_limited' && last?.category === 'rate_limited') {
          failure = { ...failure, category: 'project_quota' };
        }
        last = failure;
        const { category, status, retryAfterMs } = failure;
        const ofProject = category === 'project_quota' || category === 'project_blocked';
        const effect = KEY_EFFECTS[category];

        let cooldown: number | undefined;
        if (ofProject) {
          await record(health.markUnrelated(lease, category));
          cooldown = await record(pauseProject(project, model, startedAt, failure));
          projectSettled = true;
        } else if (effect) {
          cooldown = await record(health.markFailure(lease, category, effect, retryAfterMs));
        } else {
          await record(health.markUnrelated(lease, category));
        }
        log('failed', { category, status, cooldownMs: cooldown, state: ofProject ? undefined : effect?.state });
        if (category === 'invalid_key' || category === 'permission') {
          logger.error('ai_key_refused', { key: key.alias, model, category, status });
        }
        if (ofProject) {
          logger.error('ai_limit_reached', { model, category, status, cooldownMs: cooldown });
          throw new AiUnavailableError(category, cooldown ?? retryAfterMs);
        }
        if (!TRY_ANOTHER_KEY.has(category)) throw err;
        if (attempt <= maxRetries && category !== 'invalid_key' && category !== 'permission') {
          const pause = Math.min(2000, 250 * 2 ** (attempt - 1)) * (0.5 + Math.random() / 2);
          await sleep(Math.max(0, Math.min(pause, deadline - Date.now())));
        }
      }
    }
  } finally {
    if (project && !projectSettled) await record(health.giveBack(project));
  }
  throw new AiUnavailableError(last?.category ?? 'busy', await timeUntilFree(keys, model));
}

/** Refuses while a limit of the whole project is known. Afterwards one request tries before the others follow. */
async function enterProject(model: string, trialMs: number): Promise<health.Lease | null> {
  const id = health.projectId(model);
  const [state] = await health.read([id]);
  if (!state || state.state === 'AVAILABLE') return null;
  const lease = await health.take([id], model, trialMs);
  if (lease) return lease;
  const wait = state.cooldownUntil - Date.now();
  throw new AiUnavailableError(state.lastCategory as FailureCategory, wait > 0 ? wait : LONGEST_KEY_WAIT_MS);
}

async function pauseProject(trial: health.Lease | null, model: string, startedAt: number, failure: Failure) {
  const lease = trial ?? (await health.take([health.projectId(model)], model, 0));
  // Without a lease another request has just paused it, so this only makes sure the wait is long enough
  const known = lease ? { ...lease, startedAt } : { id: health.projectId(model), startedAt: 0, failures: 0, trial: false };
  return health.markFailure(known, failure.category, projectEffect(failure), failure.retryAfterMs);
}

async function waitForKey(keys: GeminiKey[], model: string, deadline: number, attemptMs: number) {
  const groups = [keys.filter((k) => k.preferred), keys.filter((k) => !k.preferred)];
  const giveUpAt = Math.min(Date.now() + LONGEST_KEY_WAIT_MS, deadline - SHORTEST_ATTEMPT_MS);
  while (Date.now() < giveUpAt) {
    for (const group of groups) {
      const lease = await health.take(group.map((k) => health.stateId(k.id, model)), model, attemptMs + 5000);
      const key = lease && group.find((k) => health.stateId(k.id, model) === lease.id);
      if (key) return { key, lease };
    }
    const free = Date.now() + ((await timeUntilFree(keys, model)) ?? 0);
    if (free >= giveUpAt) return null;
    // Spread out, so that waiting requests do not all come back at the same moment
    await sleep(Math.min(Math.max(free - Date.now(), 50), 500) + Math.random() * 100);
  }
  return null;
}

async function timeUntilFree(keys: GeminiKey[], model: string): Promise<number | undefined> {
  const states = await record(health.read(keys.map((k) => health.stateId(k.id, model))));
  if (!states?.length) return undefined;
  return Math.max(0, Math.min(...states.map((s) => s.cooldownUntil)) - Date.now());
}

/** For the admin. Keys appear as numbers only, never one by one. */
export async function geminiHealth() {
  const { failover, maxRetries, timeoutMs } = geminiSettings();
  const now = Date.now();
  const models = await Promise.all(
    [TEXT_MODEL, SPEECH_MODEL].map(async (model) => {
      const keys = geminiKeys(model);
      const project = health.projectId(model);
      const all = await health.read([project, ...keys.map((k) => health.stateId(k.id, model))]);
      const states = all.filter((s) => s._id !== project);
      const paused = all.find((s) => s._id === project && s.cooldownUntil > now);
      const unavailable = states.filter((s) => s.cooldownUntil > now || s.probeUntil > now);
      const byState: Record<string, number> = {};
      for (const { state } of unavailable) byState[state] = (byState[state] ?? 0) + 1;
      const recentFailures: Record<string, number> = {};
      for (const s of states.filter((k) => k.lastCategory && k.lastFailureAt > now - 86_400_000)) {
        recentFailures[s.lastCategory] = (recentFailures[s.lastCategory] ?? 0) + 1;
      }
      const sum = (field: 'requests' | 'successes' | 'failed') => states.reduce((n, s) => n + s[field], 0);
      const latest = (field: 'lastSuccessAt' | 'lastFailureAt') => {
        const at = Math.max(0, ...states.map((s) => s[field]));
        return at ? new Date(at).toISOString() : null;
      };
      return {
        model,
        configuredKeys: keys.length,
        eligibleKeys: paused ? 0 : keys.length - unavailable.length,
        unavailableKeys: paused ? keys.length : unavailable.length,
        unavailableByState: byState,
        projectPausedUntil: paused ? new Date(paused.cooldownUntil).toISOString() : null,
        /** How many keys failed last for each reason, in the past day. */
        recentFailures,
        requests: sum('requests'),
        successes: sum('successes'),
        failures: sum('failed'),
        lastSuccessAt: latest('lastSuccessAt'),
        lastFailureAt: latest('lastFailureAt'),
      };
    }),
  );
  return { failoverEnabled: failover, maxRetries, requestTimeoutMs: timeoutMs, models };
}
