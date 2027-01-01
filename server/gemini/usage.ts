import crypto from 'node:crypto';
import { AiQuota, AiUsage } from '../models/index.ts';
import { errorFields, logger } from '../utils/logger.ts';
import { currentRequestId } from '../utils/requestContext.ts';
import { geminiKey, SPEECH_MODEL, TEXT_MODEL } from './config.ts';
import type { Failure } from './failures.ts';
import { estimateCostUsd, PRICES_CHECKED_ON, type Tokens } from './pricing.ts';

const DAY = 86_400_000;
export const KEEP_DAYS = 90;
export const DAILY_GEMINI_LIMIT = 5;

/** Atomically reserves one real provider attempt and one active slot across restarts/workers. */
export async function reserveDailyRequest(
  userId: string,
  leaseMs: number,
): Promise<{ status: 'reserved'; day: string; leaseId: string } | { status: 'daily_limit' | 'busy' }> {
  const now = new Date();
  const dateParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((item) => item.type === type)!.value;
  const day = `${part('year')}-${part('month')}-${part('day')}`;
  const id = `ai-quota:${userId}:${day}`;
  const expiresAt = new Date(now.getTime() + 2 * DAY);
  const leaseId = crypto.randomUUID();

  // A simultaneous first request may win this upsert. The deterministic id keeps the row unique.
  try {
    await AiQuota.collection.updateOne(
      { _id: id as never },
      { $setOnInsert: { userId, day, requests: 0, expireAt: expiresAt } },
      { upsert: true },
    );
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
  }

  const result = await AiQuota.collection.updateOne(
    {
      _id: id as never,
      requests: { $lt: DAILY_GEMINI_LIMIT },
      $or: [{ inFlightUntil: { $exists: false } }, { inFlightUntil: { $lte: now } }],
    },
    {
      $inc: { requests: 1 },
      $set: { inFlightUntil: new Date(now.getTime() + leaseMs), leaseId },
    },
  );
  if (result.matchedCount === 1) return { status: 'reserved', day, leaseId };
  const current = await AiQuota.collection.findOne({ _id: id as never }, { projection: { requests: 1 } });
  return current && Number(current.requests) >= DAILY_GEMINI_LIMIT
    ? { status: 'daily_limit' }
    : { status: 'busy' };
}

/** Clears a reservation even if the request failed; the daily attempt remains counted. */
export async function releaseDailyRequest(userId: string, day: string, leaseId: string): Promise<void> {
  await AiQuota.collection.updateOne(
    { _id: `ai-quota:${userId}:${day}` as never, leaseId },
    { $unset: { inFlightUntil: '', leaseId: '' } },
  );
}

interface Result {
  model: string;
  startedAt: number;
  ms: number;
  tokens?: Tokens;
  failure?: Failure;
}

/** Notes one request to Google: numbers and codes only. It holds nothing about who asked or what. */
export async function recordUsage({ model, startedAt, ms, tokens, failure }: Result): Promise<void> {
  try {
    await AiUsage.collection.insertOne(
      {
        _id: crypto.randomUUID() as never,
        at: new Date(startedAt),
        requestId: currentRequestId(),
        model,
        ok: !failure,
        ms,
        inputTokens: tokens?.input,
        cachedTokens: tokens?.cached,
        outputTokens: tokens?.output,
        costUsd: tokens && estimateCostUsd(model, tokens, new Date(startedAt)),
        category: failure?.category,
        httpStatus: failure?.status,
        providerCode: failure?.providerCode,
        quotaId: failure?.quotaId,
        expireAt: new Date(startedAt + KEEP_DAYS * DAY),
      },
      { ignoreUndefined: true },
    );
  } catch (err) {
    // Bookkeeping must not cost the patient an answer that has already arrived
    logger.warn('ai_usage_not_saved', { requestId: currentRequestId(), ...errorFields(err) });
  }
}

const count = (condition: unknown) => ({ $sum: { $cond: [condition, 1, 0] } });

/** Totals for the admin, from the app's own records. Google's dashboards decide what is billed. */
export async function usageSummary(days: number) {
  const since = new Date(Date.now() - days * DAY);
  const [models, recent, failures] = await Promise.all([
    AiUsage.collection
      .aggregate([
        { $match: { at: { $gte: since } } },
        {
          $group: {
            _id: '$model',
            requests: { $sum: 1 },
            successful: count('$ok'),
            failed: count({ $not: ['$ok'] }),
            inputTokens: { $sum: '$inputTokens' },
            outputTokens: { $sum: '$outputTokens' },
            averageMs: { $avg: { $cond: ['$ok', '$ms', null] } },
            costUsd: { $sum: '$costUsd' },
            withoutCost: count({ $and: ['$ok', { $eq: [{ $type: '$costUsd' }, 'missing'] }] }),
          },
        },
        { $sort: { requests: -1, _id: 1 } },
      ])
      .toArray(),
    AiUsage.collection
      .find(
        { at: { $gte: since } },
        { projection: { _id: 0, at: 1, model: 1, ok: 1, ms: 1, inputTokens: 1, outputTokens: 1, costUsd: 1 } },
      )
      .sort({ at: -1 })
      .limit(100)
      .toArray(),
    AiUsage.collection
      .aggregate([
        { $match: { at: { $gte: since }, ok: false } },
        { $group: { _id: '$category', requests: { $sum: 1 }, lastAt: { $max: '$at' } } },
        { $sort: { requests: -1, _id: 1 } },
      ])
      .toArray(),
  ]);
  const sum = (field: string) => models.reduce((n, m) => n + Number(m[field]), 0);
  const successful = sum('successful');
  return {
    days,
    since: since.toISOString(),
    keyConfigured: Boolean(geminiKey()),
    configuredModels: { text: TEXT_MODEL, speech: SPEECH_MODEL },
    pricesCheckedOn: PRICES_CHECKED_ON,
    totals: {
      requests: sum('requests'),
      successful,
      failed: sum('failed'),
      inputTokens: sum('inputTokens'),
      outputTokens: sum('outputTokens'),
      averageMs: successful > 0 ? models.reduce((n, m) => n + (m.averageMs ?? 0) * m.successful, 0) / successful : null,
      costUsd: sum('costUsd'),
      /** Answers whose cost could not be estimated. The sum above leaves them out. */
      withoutCost: sum('withoutCost'),
    },
    models: models.map(({ _id, ...numbers }) => ({ model: String(_id), ...numbers })),
    failures: failures.map((f) => ({ category: String(f._id), requests: f.requests, lastAt: f.lastAt })),
    recent,
  };
}
