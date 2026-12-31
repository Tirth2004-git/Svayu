/** The one Gemini key, its failures and the usage records, with a stand-in for Google. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { connectDatabase, disconnectDatabase } from '../server/database/connection.ts';
import { checkGeminiSettings, SPEECH_MODEL, TEXT_MODEL } from '../server/gemini/config.ts';
import { classifyFailure } from '../server/gemini/failures.ts';
import { estimateCostUsd } from '../server/gemini/pricing.ts';
import { AiUnavailableError, askGemini } from '../server/gemini/service.ts';
import { usageSummary } from '../server/gemini/usage.ts';
import { AiUsage } from '../server/models/index.ts';
import { dropDatabase, type FakeAi, newDatabaseUrl, rawDatabase, signInAdmin, startApp, startFakeAi, type TestApp } from './helpers.ts';

const KEY = 'AQ.TestSecretKey';
const problem = (code: number, status: string, message = status, details: object[] = []) => ({
  status: code,
  body: { error: { code, status, message, details } },
});
const QUOTA = problem(429, 'RESOURCE_EXHAUSTED', 'You exceeded your current quota.', [
  { violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel' }] },
  { retryDelay: '34s' },
]);
const NO_CREDIT = problem(402, 'FAILED_PRECONDITION', 'Your prepayment credits are depleted.');
const NO_BILLING = problem(403, 'PERMISSION_DENIED', 'This API method requires billing to be enabled. BILLING_DISABLED');
const INVALID = problem(400, 'INVALID_ARGUMENT', 'API key not valid.', [{ reason: 'API_KEY_INVALID' }]);
const NO_MODEL = problem(404, 'NOT_FOUND', 'models/x is not found for API version v1beta');
const DOWN = problem(503, 'UNAVAILABLE', 'The model is overloaded.');
const answered = (text: unknown) => ({
  status: 200,
  body: {
    id: 'test',
    status: 'completed',
    steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(text) }] }],
    usage: { total_input_tokens: 1000, total_cached_tokens: 200, total_output_tokens: 300, total_thought_tokens: 100 },
  },
});

const ask = (model = TEXT_MODEL) => askGemini({ model, input: 'private words of a patient', store: false });
const reasonOf = (work: Promise<unknown>) =>
  work.then(
    () => assert.fail('it was answered'),
    (err) => (err as AiUnavailableError).reason,
  );

describe('the Gemini service', () => {
  let ai: FakeAi;
  const url = newDatabaseUrl();
  const OLD = ['GEMINI_API_KEY1', 'GEMINI_API_KEY2', 'GEMINI_TTS_API_KEY'];
  const saved = () => AiUsage.collection.find().sort({ at: 1 }).toArray();

  before(async () => {
    ai = await startFakeAi();
    process.env.GOOGLE_GEMINI_BASE_URL = ai.url;
    await connectDatabase(url);
  });
  after(async () => {
    await disconnectDatabase();
    await dropDatabase(url);
    await ai.close();
  });
  beforeEach(async () => {
    ai.respond = undefined;
    ai.keys.length = 0;
    process.env.GEMINI_API_KEY = KEY;
    process.env.GEMINI_REQUEST_TIMEOUT_MS = '3000';
    for (const name of OLD) delete process.env[name];
    await AiUsage.collection.deleteMany({});
  });

  it('uses GEMINI_API_KEY alone, for text and for speech', async () => {
    for (const name of OLD) process.env[name] = 'AIzaOldKey';
    for (const model of [TEXT_MODEL, SPEECH_MODEL, TEXT_MODEL]) await ask(model);
    assert.deepEqual(ai.keys, [KEY, KEY, KEY]);
    ai.respond = () => INVALID;
    await reasonOf(ask());
    assert.deepEqual([...new Set(ai.keys)], [KEY]);
  });

  it('says when no key is set, without asking Google', async () => {
    process.env.GEMINI_API_KEY = ' ';
    process.env.GEMINI_API_KEY1 = 'AIzaOldKey';
    assert.equal(await reasonOf(ask()), 'not_configured');
    assert.equal(ai.keys.length, 0);
  });

  for (const [answer, reason] of [
    [QUOTA, 'quota'],
    [NO_CREDIT, 'billing'],
    [NO_BILLING, 'billing'],
    [problem(429, 'RESOURCE_EXHAUSTED', 'Your prepaid credits are used up.'), 'billing'],
    [INVALID, 'invalid_key'],
    [problem(401, 'UNAUTHENTICATED'), 'invalid_key'],
    [problem(403, 'PERMISSION_DENIED'), 'permission'],
    [NO_MODEL, 'model_unavailable'],
    [problem(400, 'INVALID_ARGUMENT', 'Unable to process input image'), 'request_refused'],
    [problem(504, 'DEADLINE_EXCEEDED'), 'timeout'],
  ] as const) {
    it(`asks once and reports "${reason}" for ${answer.status} ${answer.body.error.message}`, async () => {
      ai.respond = () => answer;
      assert.equal(await reasonOf(ask()), reason);
      assert.equal(ai.keys.length, 1);
    });
  }

  it('tries once more after a short outage or a lost connection, and then stops', async () => {
    let calls = 0;
    ai.respond = () => (++calls === 1 ? DOWN : undefined);
    assert.equal((await ask()).status, 'completed');
    assert.equal(calls, 2);
    ai.keys.length = 0;
    ai.respond = () => DOWN;
    assert.equal(await reasonOf(ask()), 'server_error');
    assert.equal(ai.keys.length, 2);
    ai.keys.length = 0;
    ai.respond = () => 'hang_up';
    assert.equal(await reasonOf(ask()), 'network');
    assert.equal(ai.keys.length, 2);
  });

  it('gives up after the timeout', async () => {
    process.env.GEMINI_REQUEST_TIMEOUT_MS = '1000';
    ai.respond = () => ({ status: 200, delayMs: 2500 });
    const started = Date.now();
    assert.equal(await reasonOf(ask()), 'timeout');
    assert.ok(Date.now() - started < 2400);
    assert.equal(ai.keys.length, 1);
  });

  it('passes on only a waiting time that Google gave', async () => {
    const waitAfter = (answer: typeof QUOTA) => {
      ai.respond = () => answer;
      return ask().catch((err: AiUnavailableError) => err.retryAfterMs);
    };
    assert.equal(await waitAfter(QUOTA), 34_000);
    assert.equal(await waitAfter(problem(429, 'RESOURCE_EXHAUSTED')), undefined);
  });

  it('records tokens, time and cost, but no words, person or key', async () => {
    ai.respond = () => answered({});
    await ask();
    ai.respond = () => problem(429, 'RESOURCE_EXHAUSTED', `Slow down: private words ${KEY}`);
    await reasonOf(ask());
    const [good, bad] = await saved();
    assert.deepEqual([good.ok, good.inputTokens, good.cachedTokens, good.outputTokens], [true, 1000, 200, 400]);
    assert.ok(good.ms >= 0 && good.expireAt instanceof Date);
    assert.equal(good.costUsd, estimateCostUsd(TEXT_MODEL, { input: 1000, cached: 200, output: 400 }));
    assert.deepEqual([bad.ok, bad.category, bad.httpStatus, bad.providerCode], [false, 'quota', 429, 'RESOURCE_EXHAUSTED']);
    assert.doesNotMatch(JSON.stringify([good, bad]), /private words|Slow down|TestSecret/);
  });

  it('sums up by model and by reason, within the period', async () => {
    ai.respond = () => answered({});
    await ask();
    await ask();
    ai.respond = undefined; // An answer without token counts
    await ask(SPEECH_MODEL);
    ai.respond = () => QUOTA;
    await reasonOf(ask());
    await AiUsage.collection.insertOne({ _id: 'old' as never, at: new Date(Date.now() - 10 * 86_400_000), model: 'old-model', ok: true, ms: 5 });
    const week = await usageSummary(7);
    const { averageMs, costUsd, ...totals } = week.totals;
    assert.deepEqual(totals, { requests: 4, successful: 3, failed: 1, inputTokens: 2000, outputTokens: 800, withoutCost: 1 });
    assert.ok(averageMs! >= 0 && costUsd > 0);
    assert.deepEqual(week.models.map((m) => [m.model, (m as unknown as { requests: number }).requests]), [[TEXT_MODEL, 3], [SPEECH_MODEL, 1]]);
    assert.deepEqual(week.failures.map((f) => [f.category, f.requests]), [['quota', 1]]);
    assert.equal((await usageSummary(30)).totals.requests, 5);
    assert.doesNotMatch(JSON.stringify(week), /TestSecret/);
  });

  it('estimates the cost with the price of that day, and never guesses', () => {
    const million = { input: 1_000_000, cached: 0, output: 1_000_000 };
    assert.equal(estimateCostUsd(TEXT_MODEL, million), 9);
    assert.equal(estimateCostUsd(SPEECH_MODEL, million, new Date('2026-12-30')), 6.5);
    assert.equal(estimateCostUsd(SPEECH_MODEL, million, new Date('2027-01-02')), 13);
    assert.ok(Math.abs(estimateCostUsd(TEXT_MODEL, { input: 1_000_000, cached: 1_000_000, output: 0 })! - 0.075) < 1e-9);
    assert.equal(estimateCostUsd('some-other-model', million), undefined);
  });

  it('checks its settings when the server starts, without repeating a value', () => {
    assert.deepEqual(checkGeminiSettings(), { errors: [], warnings: [] });
    process.env.GEMINI_API_KEY1 = 'AIzaOldKey';
    process.env.GEMINI_REQUEST_TIMEOUT_MS = 'soon';
    process.env.GEMINI_API_KEY = 'two words';
    const { errors, warnings } = checkGeminiSettings();
    assert.deepEqual([errors.length, warnings.length], [2, 1]);
    assert.match(warnings[0], /GEMINI_API_KEY1/);
    assert.doesNotMatch([...errors, ...warnings].join(), /AIzaOld|two words/);
    process.env.GEMINI_API_KEY = '';
    assert.match(checkGeminiSettings().warnings[0], /switched off/);
  });

  it('sorts errors that are not from Google', () => {
    assert.equal(classifyFailure(new TypeError('x is not a function')).category, 'unknown');
    assert.equal(classifyFailure('text').category, 'unknown');
  });
});

describe('Gemini in the app', () => {
  let app: TestApp;
  let ai: FakeAi;
  let token: string;
  const PRIVATE = 'zebra-striped headache near Navsari';
  const analysis = {
    stage: 'analysis',
    reply: 'Rest and drink water.',
    possibleConditions: [{ name: 'Tension headache', why: 'Common', supportingSymptoms: [], urgency: 'routine' }],
  };
  const symptom = (language = 'en') =>
    app.request('POST', '/api/ai/assistant', { token, body: { language, message: PRIVATE, forceAnalysis: true } });

  before(async () => {
    ai = await startFakeAi();
    app = await startApp({ aiUrl: ai.url, env: { GEMINI_REQUEST_TIMEOUT_MS: '3000' } });
    ({ token } = await app.registerPatient());
  });
  after(async () => {
    await app?.stop();
    await ai?.close();
  });

  it('sends the whole conversation again after a short outage, and saves one record', async () => {
    let calls = 0;
    ai.respond = () => (++calls === 1 ? DOWN : answered(analysis));
    const history = [
      { role: 'user', text: 'My knee hurts since Monday' },
      { role: 'assistant', text: 'Did you fall?' },
    ];
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'Yes, on the stairs', history } });
    assert.equal(res.status, 200);
    assert.equal(ai.requests.length, 2);
    assert.deepEqual(ai.requests[1], ai.requests[0]);
    const sent = JSON.stringify(ai.requests[1]);
    for (const words of ['My knee hurts since Monday', 'Did you fall?', 'Yes, on the stairs']) assert.ok(sent.includes(words));
    assert.equal((await rawDatabase(app.mongoUrl)).timeline_events.length, 1);
  });

  for (const [answer, status, code] of [
    [QUOTA, 429, 'AI_LIMIT_REACHED'],
    [NO_BILLING, 503, 'AI_BILLING'],
    [INVALID, 503, 'AI_KEY_INVALID'],
    [NO_MODEL, 503, 'AI_MODEL_UNAVAILABLE'],
    ['hang_up', 503, 'AI_NETWORK'],
    [{ status: 200, delayMs: 4000 }, 503, 'AI_TIMEOUT'],
    [DOWN, 503, 'AI_UNAVAILABLE'],
  ] as const) {
    it(`explains ${code} in English, Gujarati and Hindi, and saves nothing`, async () => {
      const before = (await rawDatabase(app.mongoUrl)).timeline_events.length;
      ai.respond = () => answer;
      const [en, gu, hi] = await Promise.all(['en', 'gu', 'hi'].map(symptom));
      for (const res of [en, gu, hi]) assert.deepEqual([res.status, res.body.code], [status, code]);
      assert.match(en.body.error, /Your message is still here\.$/);
      assert.match(gu.body.error, /[\u0A80-\u0AFF]/);
      assert.match(hi.body.error, /[\u0900-\u097F]/);
      assert.equal(en.body.retryAfter, code === 'AI_LIMIT_REACHED' ? 34 : undefined);
      assert.equal((await rawDatabase(app.mongoUrl)).timeline_events.length, before);
    });
  }

  it('still answers an emergency while the AI is down', async () => {
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'heart attack' } });
    assert.equal(res.body.stage, 'emergency');
  });

  it('shows usage to the admin only', async () => {
    const route = '/api/admin/ai-usage';
    assert.equal((await app.request('GET', route)).status, 401);
    assert.equal((await app.request('GET', route, { token })).status, 403);
    const admin = await signInAdmin(app);
    const { status, body } = await app.request('GET', `${route}?days=7`, { token: admin });
    assert.equal(status, 200);
    assert.ok(body.totals.requests > 10 && body.totals.successful === 1);
    assert.equal(body.totals.inputTokens, 1000);
    assert.equal((await app.request('GET', `${route}?days=5000`, { token: admin })).status, 400);
  });

  it('puts no key or patient words in logs, usage records or answers', async () => {
    const lines = app.output().split('\n').filter((l) => l.includes('"ai_request"')).map((l) => JSON.parse(l));
    assert.ok(lines.length > 10);
    for (const line of lines) assert.match(line.requestId, /^[0-9a-f-]{36}$/);
    const everything = app.output() + JSON.stringify(await rawDatabase(app.mongoUrl));
    for (const text of ['test-key', 'zebra-striped']) assert.ok(!everything.includes(text), `${text} leaked`);
  });
});
