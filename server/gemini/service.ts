import { GoogleGenAI, type Interactions } from '@google/genai';
import { logger } from '../utils/logger.ts';
import { currentRequestId } from '../utils/requestContext.ts';
import { geminiKey, requestTimeoutMs } from './config.ts';
import { classifyFailure, type FailureCategory } from './failures.ts';
import type { Tokens } from './pricing.ts';
import { recordUsage } from './usage.ts';

export { SPEECH_MODEL, TEXT_MODEL } from './config.ts';

type GeminiRequest = Interactions.InteractionCreateParams.CreateModelInteractionParamsNonStreaming & { model: string };

/** Gemini did not answer. It carries no text from Google, which could quote a patient. */
export class AiUnavailableError extends Error {
  readonly reason: FailureCategory | 'not_configured';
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
/** One more try after a short outage. Never after a limit, which more requests would only make worse. */
const RETRY_ONCE = new Set<FailureCategory>(['server_error', 'network']);
const RETRY_WAIT_MS = 1000;
const LONGEST_RETRY_WAIT_MS = 5000;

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

  for (let attempt = 1; ; attempt += 1) {
    const startedAt = Date.now();
    const log = { requestId: currentRequestId(), model, attempt };
    let tokens: Tokens | undefined;
    try {
      const answer = await ai.interactions.create(request, { timeout, maxRetries: 0 }); // Repeated below, where it is counted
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
      const wait = retryAfterMs ?? RETRY_WAIT_MS;
      if (attempt > 1 || !RETRY_ONCE.has(category) || wait > LONGEST_RETRY_WAIT_MS) {
        throw new AiUnavailableError(category, retryAfterMs);
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}
