import { AiKeyState } from '../models/index.ts';
import { ONE_GROUP } from './config.ts';
import { cooldownMs, type FailureCategory, type KeyStateName } from './failures.ts';

/** After this many failures in a row, a cooldown is followed by one trial request instead of all of them. */
const TRIAL_AFTER_FAILURES = 3;

export interface StateRecord {
  _id: string;
  model: string;
  state: KeyStateName;
  failures: number;
  cooldownUntil: number;
  probeUntil: number;
  lastUsedAt: number;
  lastSuccessAt: number;
  lastFailureAt: number;
  lastCategory: string;
  requests: number;
  successes: number;
  failed: number;
}

/** Permission to send one request. It has to be settled with one of the functions below. */
export interface Lease {
  id: string;
  startedAt: number;
  failures: number;
  /** This request finds out whether the key works again. */
  trial: boolean;
}

// All changes are single atomic updates, so requests and servers never need to wait for each other's lock
const states = () => AiKeyState.collection as unknown as import('mongoose').mongo.Collection<StateRecord>;

export const stateId = (keyId: string, model: string) => `${keyId}:${model}`;
/** The record for a limit that all keys of one quota group share. */
export const groupId = (group: string, model: string) => (group === ONE_GROUP ? `project:${model}` : `project:${group}:${model}`);

const known = new Set<string>();
const STARTED_AT = Date.now();

async function addMissing(ids: string[], model: string): Promise<void> {
  try {
    await states().bulkWrite(
      ids.map((_id, i) => ({
        updateOne: {
          filter: { _id },
          update: {
            $setOnInsert: {
              model,
              state: 'AVAILABLE' as const,
              failures: 0,
              cooldownUntil: 0,
              probeUntil: 0,
              lastUsedAt: i, // New keys take their first turns in the order of their numbers
              lastSuccessAt: 0,
              lastFailureAt: 0,
              lastCategory: '',
              requests: 0,
              successes: 0,
              failed: 0,
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err; // Another request added it at the same moment
  }
  // Somebody may have repaired a refused key before restarting the server. One request finds out
  await states().updateMany(
    { _id: { $in: ids }, state: 'INVALID', lastFailureAt: { $lt: STARTED_AT } },
    { $set: { cooldownUntil: 0 } },
  );
  for (const id of ids) known.add(id);
}

/**
 * Takes the usable record that has waited longest, so each request starts at the key after the last one used.
 * Choosing and marking happen in one step in the database, so two requests or servers cannot both get the same trial.
 */
export function take(ids: string[], model: string, trialMs: number): Promise<Lease | null> {
  // When two choices collide, MongoDB repeats the second on the same key instead of looking for the next one. So the
  // choices of this server, about a millisecond each, go one after another. The requests to Google do not wait here
  const choice = lastChoice.then(() => choose(ids, model, trialMs));
  lastChoice = choice.catch(() => undefined);
  return choice;
}

let lastChoice: Promise<unknown> = Promise.resolve();

async function choose(ids: string[], model: string, trialMs: number): Promise<Lease | null> {
  if (ids.length === 0) return null;
  if (ids.some((id) => !known.has(id))) await addMissing(ids, model);
  const now = Date.now();
  const before = await states().findOneAndUpdate(
    { _id: { $in: ids }, cooldownUntil: { $lte: now }, probeUntil: { $lte: now } },
    [
      {
        $set: {
          lastUsedAt: { $toLong: '$$NOW' }, // The clock of the database, so that all servers agree on the order
          requests: { $add: ['$requests', 1] },
          probeUntil: { $cond: [NEEDS_TRIAL, now + trialMs, 0] },
        },
      },
    ],
    { sort: { lastUsedAt: 1, requests: 1 }, returnDocument: 'before' },
  );
  if (!before) return null;
  return { id: before._id, startedAt: now, failures: before.failures, trial: needsTrial(before) };
}

// The end of a cooldown does not prove that a limit is over, so one request tries first
const TRIAL_STATES: KeyStateName[] = ['RATE_LIMITED', 'INVALID', 'DISABLED'];
const NEEDS_TRIAL = { $or: [{ $in: ['$state', TRIAL_STATES] }, { $gte: ['$failures', TRIAL_AFTER_FAILURES] }] };
const needsTrial = (r: StateRecord) => TRIAL_STATES.includes(r.state) || r.failures >= TRIAL_AFTER_FAILURES;

export const read = (ids: string[]) => states().find({ _id: { $in: ids } }).toArray();

const endTrial = (lease: Lease) => (lease.trial ? { probeUntil: 0 } : {});

export async function markSuccess(lease: Lease): Promise<void> {
  const lastSuccessAt = Date.now();
  // A request that began before the latest failure does not prove that the key has recovered since
  const recovered = await states().updateOne(
    { _id: lease.id, lastFailureAt: { $lt: lease.startedAt } },
    {
      $set: { state: 'AVAILABLE', failures: 0, cooldownUntil: 0, probeUntil: 0, lastSuccessAt },
      $inc: { successes: 1 },
    },
  );
  if (recovered.matchedCount > 0) return;
  await states().updateOne({ _id: lease.id }, { $set: { lastSuccessAt, ...endTrial(lease) }, $inc: { successes: 1 } });
}

/** Starts a cooldown and returns its length. */
export async function markFailure(
  lease: Pick<Lease, 'id' | 'startedAt' | 'failures' | 'trial'>,
  category: FailureCategory,
  effect: { state: KeyStateName; first: number; longest: number },
  retryAfterMs?: number,
): Promise<number> {
  const now = Date.now();
  const wait = cooldownMs(effect, lease.failures + 1, retryAfterMs);
  const seen = { lastFailureAt: now, lastCategory: category };
  const counted = await states().updateOne(
    { _id: lease.id, lastFailureAt: { $lt: lease.startedAt } },
    {
      $set: { ...seen, state: effect.state, failures: lease.failures + 1, cooldownUntil: now + wait, probeUntil: 0 },
      $inc: { failed: 1 },
    },
  );
  if (counted.matchedCount > 0) return wait;
  // Requests that were under way together fail together. That is one problem, so the backoff grows once
  const lasting = effect.state === 'INVALID' || effect.state === 'DISABLED';
  await states().updateOne(
    { _id: lease.id },
    {
      $set: { ...seen, ...(lasting ? { state: effect.state } : {}), ...endTrial(lease) },
      $max: { cooldownUntil: now + wait },
      $inc: { failed: 1 },
    },
  );
  return wait;
}

/** For a failure that says nothing about the key. */
export async function markUnrelated(lease: Lease, category: FailureCategory): Promise<void> {
  await states().updateOne(
    { _id: lease.id },
    { $set: { lastCategory: category, lastFailureAt: Date.now(), ...endTrial(lease) }, $inc: { failed: 1 } },
  );
}

/** Lets the next request try, without a result. */
export async function giveBack(lease: Lease): Promise<void> {
  if (lease.trial) await states().updateOne({ _id: lease.id }, { $set: { probeUntil: 0 } });
}
