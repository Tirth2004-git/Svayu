import { GoogleGenAI, type Interactions } from '@google/genai';
import { logger } from '../utils/logger.ts';
import { currentRequestId, currentUserId } from '../utils/requestContext.ts';
import { geminiKey, requestTimeoutMs } from './config.ts';
import { classifyFailure, type FailureCategory } from './failures.ts';
import type { Tokens } from './pricing.ts';
import { DAILY_GEMINI_LIMIT, recordUsage, releaseDailyRequest, reserveDailyRequest } from './usage.ts';

export { SPEECH_MODEL, TEXT_MODEL } from './config.ts';

type GeminiRequest = Interactions.InteractionCreateParams.CreateModelInteractionParamsNonStreaming & { model: string };

/** Covers parallel calls even when a long request crosses the India-local midnight boundary. */
const inFlightUsers = new Set<string>();

/** Gemini did not answer. It carries no text from Google, which could quote a patient. */
export class AiUnavailableError extends Error {
  readonly reason: FailureCategory | 'not_configured' | 'daily_limit' | 'busy';
  /** Only when Google said how long to wait. */
  readonly retryAfterMs?: number;

  constructor(reason: AiUnavailableError['reason'], retryAfterMs?: number) {
    super(`The AI service is unavailable: ${reason}`);
    this.name = 'AiUnavailableError';
    this.reason = reason;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Long answers, such as a weekly plan, and files that have to be read. */
const SLOW_FACTOR = 3;
let client: { key: string; ai: GoogleGenAI } | undefined;

function gemini(): GoogleGenAI {
  const key = geminiKey();
  if (!key) throw new AiUnavailableError('not_configured');
  if (client?.key !== key) {
    client = {
      key,
      ai: new GoogleGenAI({ apiKey: key, apiVersion: 'v1beta', httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } }),
    };
  }
  return client.ai;
}

function tokensOf(usage: Interactions.Usage | undefined): Tokens | undefined {
  if (!usage) return undefined;
  return {
    input: (usage.total_input_tokens ?? 0) + (usage.total_tool_use_tokens ?? 0),
    cached: usage.total_cached_tokens ?? 0,
    output: (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0),
  };
}

/** Every Gemini request of the app goes through here. */
export async function askGemini(request: GeminiRequest, { slow = false } = {}) {
  const ai = gemini();
  const { model } = request;
  const timeout = requestTimeoutMs() * (slow ? SLOW_FACTOR : 1);
  const userId = currentUserId();
  if (userId && inFlightUsers.has(userId)) throw new AiUnavailableError('busy', 1000);
  if (userId) inFlightUsers.add(userId);
  let quotaDay: string | undefined;
  let leaseId: string | undefined;

  try {
    // Routes are authenticated before reaching here. Direct internal callers without an HTTP user
    // context (such as maintenance code) do not consume a patient's quota.
    if (userId) {
      const reservation = await reserveDailyRequest(userId, timeout + 30_000);
      if (reservation.status !== 'reserved') throw new AiUnavailableError(reservation.status, 1000);
      quotaDay = reservation.day;
      leaseId = reservation.leaseId;
    }

    const startedAt = Date.now();
    const log = { requestId: currentRequestId(), model };
    let tokens: Tokens | undefined;
    const limitedRequest = request.response_format?.type === 'audio'
      ? request
      : {
          ...request,
          generation_config: {
            ...request.generation_config,
            max_output_tokens: Math.min(request.generation_config?.max_output_tokens ?? 1536, 1536),
          },
        };
    try {
      // Exactly one outbound attempt. Provider or network failures are returned without retrying.
      const answer = await ai.interactions.create(limitedRequest, { timeout, maxRetries: 0 });
      tokens = tokensOf(answer.usage);
      if (answer.status === 'failed') throw Object.assign(new Error('The interaction failed'), { status: 500 });
      const ms = Date.now() - startedAt;
      logger.info('ai_request', { ...log, outcome: 'answered', ms });
      await recordUsage({ model, startedAt, ms, tokens });
      return answer;
    } catch (err) {
      const failure = classifyFailure(err);
      const { category, status, providerCode, quotaId, retryAfterMs } = failure;
      const ms = Date.now() - startedAt;
      logger.warn('ai_request', { ...log, outcome: 'failed', category, status, providerCode, quotaId, ms });
      await recordUsage({ model, startedAt, ms, tokens, failure });
      throw new AiUnavailableError(category, retryAfterMs);
    }
  } finally {
    if (userId && quotaDay && leaseId) await releaseDailyRequest(userId, quotaDay, leaseId).catch(() => {});
    if (userId) inFlightUsers.delete(userId);
  }
}

export { DAILY_GEMINI_LIMIT };
