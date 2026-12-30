import crypto from 'node:crypto';
import { GoogleGenAI, type Interactions } from '@google/genai';
import { AiFailure } from '../models/index.ts';
import { errorFields, logger } from '../utils/logger.ts';
import { currentRequestId } from '../utils/requestContext.ts';
import { type GeminiKey, geminiKeys, geminiSettings, SPEECH_MODEL, TEXT_MODEL } from './config.ts';
import { classifyFailure, describeFailure, type Failure, type FailureCategory, KEY_EFFECTS, projectEffect } from './failures.ts';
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

/** When the time until a key is free is not known. */
const USUAL_WAIT_MS = 5000;
/** Less time than this is not enough for an answer. */
const SHORTEST_ATTEMPT_MS = 500;
/** Long answers, such as a weekly plan, and files that have to be read. */
const SLOW_FACTOR = 3;
const KEEP_FAILURES_MS = 30 * 86_400_000;

/** Failures of this key or this moment. After any other, such as a refused request, another key would fail too. */
const TRY_ANOTHER_KEY = new Set<FailureCategory>(['rate_limited', 'server_error', 'network', 'timeout', 'invalid_key']);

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

interface FailedTry {
  key: GeminiKey;
  at: number;
  failure: Failure;
  cooldownMs?: number;
}

async function saveFailures(model: string, tries: FailedTry[], answered: boolean): Promise<void> {
  if (tries.length === 0) return;
  await AiFailure.collection.insertMany(
    tries.map(({ key, at, failure, cooldownMs }, i) => ({
      _id: crypto.randomUUID() as never,
      requestId: currentRequestId(),
      at: new Date(at).toISOString(),
      model,
      key: key.alias,
      quotaGroup: key.quotaGroup,
      attempt: i + 1,
      httpStatus: failure.status,
      providerCode: failure.providerCode,
      category: failure.category,
      message: describeFailure(failure),
      cooldownMs,
      nextKeyTried: answered || i < tries.length - 1,
      expireAt: new Date(at + KEEP_FAILURES_MS),
    })),
    { ignoreUndefined: true },
  );
}

/**
 * Every Gemini request goes through here. It asks with one key and waits for the result. Only after a failure that
 * another key can solve does it send the same request with the next key: each key once, one at a time, until one
 * answers. Keys that are known to be unavailable are skipped without asking. Callers save records and send
 * notifications after it has returned, so changing keys can never repeat those.
 */
export async function askGemini(request: GeminiRequest, { slow = false } = {}) {
  const { model } = request;
  const keys = geminiKeys(model);
  if (keys.length === 0) throw new AiUnavailableError('not_configured');
  const { timeoutMs } = geminiSettings();
  const attemptMs = slow ? timeoutMs * SLOW_FACTOR : timeoutMs;
  const allowedMs = slow ? attemptMs : attemptMs * 2;
  const deadline = Date.now() + allowedMs;

  const { trials, paused } = await enterGroups(keys, model, allowedMs);
  let left = keys.filter((k) => !paused.has(k.quotaGroup));
  if (left.length === 0) throw soonest([...paused.values()]);
  const failed: FailedTry[] = [];
  let answered = false;
  try {
    while (deadline - Date.now() > SHORTEST_ATTEMPT_MS) {
      const chosen = await nextKey(left, model, attemptMs);
      if (!chosen) break;
      const { key, lease } = chosen;
      left = left.filter((k) => k !== key); // Never twice for one request
      const startedAt = Date.now();
      const log = { requestId: currentRequestId(), model, key: key.alias, attempt: failed.length + 1 };
      const trial = trials.get(key.quotaGroup);

      try {
        const answer = await clientFor(key).interactions.create(request, {
          timeout: Math.min(attemptMs, deadline - startedAt),
          maxRetries: 0, // The SDK must not repeat it with the same key
        });
        if (answer.status === 'failed') throw Object.assign(new Error('The interaction failed'), { status: 500 });
        answered = true;
        logger.info('ai_attempt', { ...log, outcome: 'answered', status: 200, ms: Date.now() - startedAt });
        await record(health.markSuccess(lease));
        if (trial) {
          await record(health.markSuccess(trial));
          trials.delete(key.quotaGroup);
        }
        return answer;
      } catch (err) {
        const failure = classifyFailure(err);
        const { category, status, retryAfterMs, providerCode } = failure;
        const ofProject = category === 'project_quota' || category === 'project_blocked';
        const effect = KEY_EFFECTS[category];

        let cooldownMs: number | undefined;
        if (ofProject) {
          await record(health.markUnrelated(lease, category));
          cooldownMs = await record(pauseGroup(trial, key.quotaGroup, model, startedAt, failure));
          trials.delete(key.quotaGroup);
        } else if (effect) {
          cooldownMs = await record(health.markFailure(lease, category, effect, retryAfterMs));
        } else {
          await record(health.markUnrelated(lease, category));
        }
        failed.push({ key, at: startedAt, failure, cooldownMs });
        logger.warn('ai_attempt', {
          ...log,
          outcome: 'failed',
          status,
          providerCode,
          category,
          message: describeFailure(failure),
          state: ofProject ? undefined : effect?.state,
          cooldownMs,
          ms: Date.now() - startedAt,
        });
        if (category === 'invalid_key' || category === 'permission') {
          logger.error('ai_key_refused', { key: key.alias, model, category, status });
        }
        if (ofProject) {
          const affected = keys.filter((k) => k.quotaGroup === key.quotaGroup).map((k) => k.alias).join(' ');
          logger.error('ai_limit_reached', { model, quotaGroup: key.quotaGroup, mayAffect: affected, category, status, cooldownMs });
          // Not even with a key of another project: that would get around the limit
          throw new AiUnavailableError(category, cooldownMs);
        }
        if (category === 'permission') throw new AiUnavailableError(category);
        if (!TRY_ANOTHER_KEY.has(category)) throw err;
      }
    }
  } finally {
    for (const trial of trials.values()) await record(health.giveBack(trial));
    await record(saveFailures(model, failed, answered));
  }
  throw new AiUnavailableError(failed.at(-1)?.failure.category ?? 'busy', await timeUntilFree(keys, model));
}

const soonest = (errors: AiUnavailableError[]) =>
  errors.reduce((a, b) => ((b.retryAfterMs ?? 0) < (a.retryAfterMs ?? 0) ? b : a));

/**
 * Finds the quota groups with a known limit, whose keys must not be asked. When such a pause is over, one request
 * tries before the others follow.
 */
async function enterGroups(keys: GeminiKey[], model: string, trialMs: number) {
  const trials = new Map<string, health.Lease>();
  const paused = new Map<string, AiUnavailableError>();
  const names = [...new Set(keys.map((k) => k.quotaGroup))];
  const states = await health.read(names.map((name) => health.groupId(name, model)));
  for (const name of names) {
    const id = health.groupId(name, model);
    const state = states.find((s) => s._id === id);
    if (!state || state.state === 'AVAILABLE') continue;
    const trial = await health.take([id], model, trialMs);
    const wait = state.cooldownUntil - Date.now();
    if (trial) trials.set(name, trial);
    else paused.set(name, new AiUnavailableError(state.lastCategory as FailureCategory, wait > 0 ? wait : USUAL_WAIT_MS));
  }
  return { trials, paused };
}

async function pauseGroup(trial: health.Lease | undefined, group: string, model: string, startedAt: number, failure: Failure) {
  const id = health.groupId(group, model);
  const lease = trial ?? (await health.take([id], model, 0));
  // Without a lease another request has just paused it, so this only makes sure the wait is long enough
  const known = lease ? { ...lease, startedAt } : { id, startedAt: 0, failures: 0, trial: false };
  return health.markFailure(known, failure.category, projectEffect(failure), failure.retryAfterMs);
}

/** The next available key in turn, or null. It never waits for one. */
async function nextKey(keys: GeminiKey[], model: string, attemptMs: number) {
  for (const preferred of [true, false]) {
    const group = keys.filter((k) => k.preferred === preferred);
    const lease = await health.take(group.map((k) => health.stateId(k.id, model)), model, attemptMs + 5000);
    const key = lease && group.find((k) => health.stateId(k.id, model) === lease.id);
    if (key) return { key, lease };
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
  const { failover, timeoutMs } = geminiSettings();
  const now = Date.now();
  const models = await Promise.all(
    [TEXT_MODEL, SPEECH_MODEL].map(async (model) => {
      const keys = geminiKeys(model);
      const groups = [...new Set(keys.map((k) => k.quotaGroup))];
      const limits = await health.read(groups.map((g) => health.groupId(g, model)));
      const paused = limits.filter((s) => s.cooldownUntil > now);
      const pausedIds = new Set(paused.map((s) => s._id));
      const states = await health.read(keys.map((k) => health.stateId(k.id, model)));
      const unavailable = states.filter((s) => s.cooldownUntil > now || s.probeUntil > now);
      const unavailableIds = new Set(unavailable.map((s) => s._id));
      const eligible = keys.filter(
        (k) => !pausedIds.has(health.groupId(k.quotaGroup, model)) && !unavailableIds.has(health.stateId(k.id, model)),
      ).length;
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
        quotaGroups: groups.length,
        eligibleKeys: eligible,
        unavailableKeys: keys.length - eligible,
        unavailableByState: byState,
        /** The first group that opens again. */
        projectPausedUntil: paused.length > 0 ? new Date(Math.min(...paused.map((s) => s.cooldownUntil))).toISOString() : null,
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
  return { failoverEnabled: failover, requestTimeoutMs: timeoutMs, models };
}
