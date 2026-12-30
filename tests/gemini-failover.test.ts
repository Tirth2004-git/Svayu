import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { connectDatabase, disconnectDatabase } from '../server/database/connection.ts';
import { geminiKeys, geminiSettingErrors, SPEECH_MODEL, TEXT_MODEL } from '../server/gemini/config.ts';
import { classifyFailure, cooldownMs } from '../server/gemini/failures.ts';
import { AiUnavailableError, askGemini, geminiHealth } from '../server/gemini/service.ts';
import { AiFailure, AiKeyState } from '../server/models/index.ts';
import { signInAdmin, dropDatabase, type FakeAi, newDatabaseUrl, rawDatabase, startApp, startFakeAi, type TestApp } from './helpers.ts';

const SECRETS = [1, 2, 3, 4, 5, 6].map((n) => `AIzaTestSecretNumber${n}`);
const problem = (code: number, status: string, message = status, details: object[] = []) => ({
  error: { code, status, message, details },
});
const RATE = { status: 429, body: problem(429, 'RESOURCE_EXHAUSTED', 'Resource has been exhausted.') };
const DAILY = {
  status: 429,
  body: problem(429, 'RESOURCE_EXHAUSTED', 'You exceeded your current quota.', [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '34s' },
  ]),
};
const PER_MINUTE = {
  status: 429,
  body: problem(429, 'RESOURCE_EXHAUSTED', 'You exceeded your current quota.', [
    { violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel' }] },
    { retryDelay: '40s' },
  ]),
};
const INVALID = { status: 400, body: problem(400, 'INVALID_ARGUMENT', 'API key not valid.', [{ reason: 'API_KEY_INVALID' }]) };
const DENIED = { status: 403, body: problem(403, 'PERMISSION_DENIED') };
const DOWN = { status: 503, body: problem(503, 'UNAVAILABLE', 'The model is overloaded.') };

function setKeys(...numbers: number[]) {
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_TTS_API_KEY;
  for (let n = 1; n <= 6; n += 1) process.env[`GEMINI_API_KEY${n}`] = numbers.includes(n) ? SECRETS[n - 1] : '';
}
const ask = (model = TEXT_MODEL) => askGemini({ model, input: 'private words of a patient', store: false });
const refusal = (work: Promise<unknown>) =>
  work.then(
    () => assert.fail('it was answered'),
    (err) => err as AiUnavailableError,
  );

describe('Gemini keys', () => {
  let ai: FakeAi;
  const url = newDatabaseUrl();
  /** What each key number answers. The others work. */
  let faults: Record<number, ReturnType<NonNullable<FakeAi['respond']>>>;
  const used = () => ai.keys.map((k) => SECRETS.indexOf(k) + 1);
  const states = () => AiKeyState.collection.find({ _id: { $not: /^project/ } as never }).toArray();
  const endCooldowns = () => AiKeyState.collection.updateMany({}, { $set: { cooldownUntil: 0, lastFailureAt: 1 } });

  before(async () => {
    ai = await startFakeAi();
    process.env.GOOGLE_GEMINI_BASE_URL = ai.url;
    ai.respond = (key) => faults[SECRETS.indexOf(key) + 1];
    await connectDatabase(url);
  });
  after(async () => {
    await disconnectDatabase();
    await dropDatabase(url);
    await ai.close();
  });
  beforeEach(async () => {
    faults = {};
    ai.keys.length = 0;
    ai.requests.length = 0;
    process.env.GEMINI_FAILOVER_ENABLED = 'true';
    delete process.env.GEMINI_QUOTA_GROUPS;
    ai.mostAtOnce = 0;
    await AiFailure.collection.deleteMany({});
    process.env.GEMINI_REQUEST_TIMEOUT_MS = '3000';
    setKeys(1, 2, 3, 4, 5, 6);
    // The records stay, as in a running server, but forget everything
    await AiKeyState.collection.updateMany(
      {},
      { $set: { state: 'AVAILABLE', failures: 0, cooldownUntil: 0, probeUntil: 0, lastUsedAt: 0, lastSuccessAt: 0, lastFailureAt: 0, lastCategory: '', requests: 0, successes: 0, failed: 0 } },
    );
    // As for new keys, the first turns go by number
    for (const [i, key] of geminiKeys(TEXT_MODEL).entries()) {
      await AiKeyState.collection.updateOne({ _id: `${key.id}:${TEXT_MODEL}` as never }, { $set: { lastUsedAt: i } });
    }
  });

  it('gives each of six keys its turn, in order', async () => {
    for (let i = 0; i < 12; i += 1) await ask();
    assert.deepEqual(used(), [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]);
  });

  for (const failing of [0, 1, 2, 5]) {
    it(`makes exactly ${failing + 1} calls, one by one, when the first ${failing} keys fail`, async () => {
      for (let n = 1; n <= failing; n += 1) faults[n] = { ...(n % 2 ? RATE : DOWN), delayMs: 30 };
      assert.equal((await ask()).status, 'completed');
      assert.deepEqual(used(), [1, 2, 3, 4, 5, 6].slice(0, failing + 1));
      assert.equal(ai.mostAtOnce, 1);
      for (const body of ai.requests) assert.deepEqual(body, ai.requests[0], 'the next key got a different request');
    });
  }

  it('starts each request at the key after the last one used', async () => {
    faults[1] = RATE;
    faults[4] = RATE;
    const turns: number[][] = [];
    for (let i = 0; i < 4; i += 1) {
      ai.keys.length = 0;
      await ask();
      turns.push(used());
    }
    assert.deepEqual(turns, [[1, 2], [3], [4, 5], [6]]);
  });

  it('keeps a record of each failed try, without the words of the patient or of Google', async () => {
    faults[1] = { status: 429, body: problem(429, 'RESOURCE_EXHAUSTED', `Slow down: private words ${SECRETS[0]}`) };
    faults[2] = DOWN;
    await ask();
    const saved = await AiFailure.collection.find().sort({ attempt: 1 }).toArray();
    assert.deepEqual(
      saved.map((f) => [f.key, f.httpStatus, f.providerCode, f.category, f.nextKeyTried]),
      [['KEY_1', 429, 'RESOURCE_EXHAUSTED', 'rate_limited', true], ['KEY_2', 503, 'UNAVAILABLE', 'server_error', true]],
    );
    assert.ok(saved.every((f) => f.at && f.message && f.expireAt instanceof Date));
    assert.doesNotMatch(JSON.stringify(saved), /AIza|private words|Slow down/);
    for (let n = 1; n <= 6; n += 1) faults[n] = DOWN;
    await refusal(ask());
    assert.equal(await AiFailure.collection.countDocuments({ nextKeyTried: false }), 1);
  });

  it('ignores empty, missing and repeated keys', async () => {
    setKeys(2, 5);
    process.env.GEMINI_API_KEY = ` ${SECRETS[1]} `;
    process.env.GEMINI_API_KEY6 = '   ';
    assert.deepEqual(geminiKeys(TEXT_MODEL).map((k) => k.alias), ['KEY_MAIN', 'KEY_5']);
    for (let i = 0; i < 4; i += 1) await ask();
    assert.deepEqual([...new Set(used())].sort(), [2, 5]);
  });

  it('says when no key is set, without asking Google', async () => {
    setKeys();
    assert.equal((await refusal(ask())).reason, 'not_configured');
    assert.equal(ai.keys.length, 0);
  });

  it('prefers the speech key for speech only, and falls back to the others', async () => {
    setKeys(1, 2);
    process.env.GEMINI_TTS_API_KEY = SECRETS[5];
    await ask(SPEECH_MODEL);
    await ask(SPEECH_MODEL);
    assert.deepEqual(used(), [6, 6]);
    faults[6] = DOWN;
    await ask(SPEECH_MODEL);
    assert.notEqual(used().at(-1), 6);
    assert.ok(!geminiKeys(TEXT_MODEL).some((k) => k.alias === 'KEY_TTS'));
  });

  it('answers with another key after a temporary rate limit, and leaves the limited key alone', async () => {
    setKeys(1, 2);
    faults[1] = { ...RATE, headers: { 'Retry-After': '120' } };
    for (let i = 0; i < 4; i += 1) assert.equal((await ask()).status, 'completed');
    assert.equal(used().filter((k) => k === 1).length, 1);
    const limited = (await states()).find((s) => s.state === 'RATE_LIMITED')!;
    assert.ok(limited.cooldownUntil - limited.lastFailureAt >= 119_000, 'Retry-After was not respected');
  });

  it('tries every key once when all are limited, and then leaves them alone', async () => {
    for (let n = 1; n <= 6; n += 1) faults[n] = RATE;
    const err = await refusal(ask());
    assert.equal(err.reason, 'rate_limited');
    assert.ok(err.retryAfterMs! > 1000);
    assert.deepEqual(used(), [1, 2, 3, 4, 5, 6]);
    assert.equal(ai.mostAtOnce, 1);
    assert.equal((await refusal(ask())).reason, 'busy');
    assert.equal(ai.keys.length, 6);
  });

  it('pauses only the keys of the project whose quota is used up', async () => {
    process.env.GEMINI_QUOTA_GROUPS = '1,2,3;4,5,6';
    faults[1] = DAILY;
    assert.equal((await refusal(ask())).reason, 'project_quota');
    assert.deepEqual(used(), [1], 'the same request must not go to another project');
    ai.keys.length = 0;
    for (let i = 0; i < 4; i += 1) await ask();
    assert.deepEqual(used(), [4, 5, 6, 4]);
    assert.equal((await geminiHealth()).models[0].eligibleKeys, 3);
  });

  for (const [name, answer, atLeast] of [
    ['daily', DAILY, 15 * 60_000],
    ['per-minute', PER_MINUTE, 40_000],
  ] as const) {
    it(`does not change keys for a ${name} project quota, and pauses that model only`, async () => {
      for (let n = 1; n <= 6; n += 1) faults[n] = answer;
      const err = await refusal(ask());
      assert.equal(err.reason, 'project_quota');
      assert.ok(err.retryAfterMs! >= atLeast);
      assert.equal(ai.keys.length, 1);
      assert.equal((await refusal(ask())).reason, 'project_quota');
      assert.equal(ai.keys.length, 1);
      faults = {};
      await ask(SPEECH_MODEL);
    });
  }

  it('tries a paused project with one request, and opens it again when that works', async () => {
    for (let n = 1; n <= 6; n += 1) faults[n] = DAILY;
    await refusal(ask());
    await endCooldowns();
    for (let n = 1; n <= 6; n += 1) faults[n] = { ...DAILY, delayMs: 300 };
    ai.keys.length = 0;
    await Promise.all(Array.from({ length: 8 }, () => refusal(ask())));
    assert.equal(ai.keys.length, 1);
    await endCooldowns();
    faults = {};
    await ask();
    await Promise.all(Array.from({ length: 8 }, () => ask()));
  });

  it('switches an invalid key off, warns, and goes on with the others', async () => {
    faults[1] = INVALID;
    faults[2] = { status: 401, body: problem(401, 'UNAUTHENTICATED') };
    for (let i = 0; i < 10; i += 1) await ask();
    assert.equal(used().filter((k) => k === 1).length, 1);
    assert.equal(used().filter((k) => k === 2).length, 1);
    assert.equal((await states()).filter((s) => s.state === 'INVALID').length, 2);
  });

  it('checks a refused key once more after a restart', async () => {
    setKeys();
    process.env.GEMINI_API_KEY1 = 'AIzaRepairedKey';
    const [key] = geminiKeys(TEXT_MODEL);
    const later = Date.now() + 1e10;
    // As an earlier run of the server left it
    await AiKeyState.collection.insertOne({
      _id: `${key.id}:${TEXT_MODEL}` as never,
      model: TEXT_MODEL, state: 'INVALID', failures: 1, cooldownUntil: later, probeUntil: 0, lastUsedAt: 1,
      lastSuccessAt: 0, lastFailureAt: 1, lastCategory: 'invalid_key', requests: 1, successes: 0, failed: 1,
    });
    await ask();
    assert.equal(ai.keys.length, 1);
    assert.equal((await AiKeyState.collection.findOne({ _id: `${key.id}:${TEXT_MODEL}` as never }))!.state, 'AVAILABLE');
    await AiKeyState.collection.deleteOne({ _id: `${key.id}:${TEXT_MODEL}` as never });
  });

  it('stops at a key without permission, and skips it afterwards', async () => {
    faults[1] = DENIED;
    assert.equal((await refusal(ask())).reason, 'permission');
    assert.deepEqual(used(), [1]);
    assert.equal((await states()).filter((s) => s.state === 'DISABLED').length, 1);
    for (let i = 0; i < 6; i += 1) await ask();
    assert.deepEqual(used(), [1, 2, 3, 4, 5, 6, 2]);
  });

  it('does not change keys for a billing problem or a refused request', async () => {
    for (let n = 1; n <= 6; n += 1) faults[n] = { status: 403, body: problem(403, 'PERMISSION_DENIED', 'BILLING_DISABLED') };
    assert.equal((await refusal(ask())).reason, 'project_blocked');
    assert.equal(ai.keys.length, 1);
    await endCooldowns();
    for (let n = 1; n <= 6; n += 1) faults[n] = { status: 400, body: problem(400, 'INVALID_ARGUMENT', 'Bad image') };
    ai.keys.length = 0;
    assert.ok(!((await refusal(ask())) instanceof AiUnavailableError));
    assert.equal(ai.keys.length, 1);
  });

  for (const status of [500, 502, 503, 504]) {
    it(`tries each key once after a ${status}`, async () => {
      faults[1] = { status, body: problem(status, 'UNAVAILABLE') };
      setKeys(1, 2);
      await ask();
      await ask();
      assert.ok(used().includes(1) && used().includes(2));
      for (let n = 1; n <= 6; n += 1) faults[n] = { status, body: problem(status, 'UNAVAILABLE') };
      setKeys(1, 2, 3, 4, 5, 6);
      await endCooldowns();
      ai.keys.length = 0;
      await refusal(ask());
      assert.deepEqual(used().sort(), [1, 2, 3, 4, 5, 6]);
    });
  }

  it('tries another key after a lost connection or no answer in time', async () => {
    setKeys(1, 2);
    faults[1] = 'hang_up';
    await ask();
    await ask();
    process.env.GEMINI_REQUEST_TIMEOUT_MS = '1000';
    await endCooldowns();
    faults[1] = { status: 200, delayMs: 2500 };
    await ask();
    await ask();
    const [failed] = (await states()).filter((s) => s.lastCategory);
    assert.equal(failed.lastCategory, 'timeout');
  });

  it('never waits longer than its deadline', async () => {
    process.env.GEMINI_REQUEST_TIMEOUT_MS = '1000';
    for (let n = 1; n <= 6; n += 1) faults[n] = { status: 200, delayMs: 5000 };
    const started = Date.now();
    assert.equal((await refusal(ask())).reason, 'timeout');
    assert.ok(Date.now() - started < 3000);
  });

  it('tries a key once after its cooldown, and backs off longer when it still fails', async () => {
    setKeys(1);
    faults[1] = RATE;
    await refusal(ask());
    const [first] = (await states()).filter((s) => s.failures > 0);
    await endCooldowns();
    ai.keys.length = 0;
    faults[1] = { ...RATE, delayMs: 300 };
    process.env.GEMINI_REQUEST_TIMEOUT_MS = '1000';
    await Promise.all(Array.from({ length: 5 }, () => refusal(ask())));
    assert.equal(ai.keys.length, 1, 'only one request may find out whether the limit is over');
    const [second] = (await states()).filter((s) => s.failures > 0);
    assert.equal(second.failures, 2);
    assert.ok(second.cooldownUntil - second.lastFailureAt > first.cooldownUntil - first.lastFailureAt);
    await endCooldowns();
    faults = {};
    await ask();
    const [healthy] = (await states()).filter((s) => s.successes > 0);
    assert.equal(healthy.state, 'AVAILABLE');
    assert.equal(healthy.failures, 0);
  });

  it('shares requests that come together fairly, and counts one outage once', async () => {
    await Promise.all(Array.from({ length: 30 }, () => ask()));
    for (let n = 1; n <= 6; n += 1) {
      const count = used().filter((k) => k === n).length;
      assert.ok(count >= 3 && count <= 7, `key ${n} was used ${count} times`);
    }
    assert.equal((await states()).reduce((n, s) => n + s.requests, 0), 30);
    setKeys(1);
    faults[1] = { ...DOWN, delayMs: 300 };
    await Promise.all(Array.from({ length: 10 }, () => refusal(ask())));
    assert.equal(Math.max(...(await states()).map((s) => s.failures)), 1);
  });

  it('keeps to one key when failover is switched off', async () => {
    process.env.GEMINI_FAILOVER_ENABLED = 'false';
    faults[1] = INVALID;
    await refusal(ask());
    assert.deepEqual(used(), [1]);
  });

  it('sums up for the admin without naming a key', async () => {
    faults[1] = INVALID;
    for (let i = 0; i < 6; i += 1) await ask();
    const summary = await geminiHealth();
    const text = summary.models.find((m) => m.model === TEXT_MODEL)!;
    assert.equal(text.configuredKeys, 6);
    assert.equal(text.eligibleKeys, 5);
    assert.equal(text.unavailableKeys, 1);
    assert.deepEqual(text.unavailableByState, { INVALID: 1 });
    assert.deepEqual(text.recentFailures, { invalid_key: 1 });
    assert.doesNotMatch(JSON.stringify(summary), /KEY_\d|AIza/);
  });

  it('checks its settings', () => {
    assert.deepEqual(geminiSettingErrors(), []);
    process.env.GEMINI_QUOTA_GROUPS = '1,2;2,3';
    process.env.GEMINI_REQUEST_TIMEOUT_MS = 'soon';
    process.env.GEMINI_FAILOVER_ENABLED = 'maybe';
    assert.equal(geminiSettingErrors().length, 3);
  });

  it('sorts failures and keeps cooldowns within bounds', () => {
    assert.equal(classifyFailure(new TypeError('x is not a function')).category, 'unknown');
    assert.equal(classifyFailure('text').category, 'unknown');
    const effect = { first: 1000, longest: 8000 };
    for (const [failures, low] of [[1, 1000], [3, 4000], [50, 8000]]) {
      const wait = cooldownMs(effect, failures);
      assert.ok(wait >= low && wait <= low * 1.25);
    }
    assert.ok(cooldownMs(effect, 1, 60_000) >= 60_000);
  });
});

describe('failover in the app', () => {
  let app: TestApp;
  let ai: FakeAi;
  let token: string;
  const PRIVATE = 'zebra-striped headache near Navsari';
  const analysis = {
    stage: 'analysis',
    reply: 'Rest and drink water.',
    possibleConditions: [{ name: 'Tension headache', why: 'Common', supportingSymptoms: [], urgency: 'routine' }],
  };
  const symptom = () => app.request('POST', '/api/ai/assistant', { token, body: { message: PRIVATE, forceAnalysis: true } });

  before(async () => {
    ai = await startFakeAi();
    ai.answer = analysis;
    app = await startApp({
      aiUrl: ai.url,
      env: {
        ...Object.fromEntries(SECRETS.map((s, i) => [`GEMINI_API_KEY${i + 1}`, s])),
        GEMINI_REQUEST_TIMEOUT_MS: '5000',
      },
    });
    ({ token } = await app.registerPatient());
  });
  after(async () => {
    await app?.stop();
    await ai?.close();
  });

  it('saves one record although the first two tries failed', async () => {
    let calls = 0;
    ai.respond = () => (++calls <= 2 ? DOWN : undefined);
    const res = await symptom();
    assert.equal(res.status, 200);
    assert.equal(calls, 3);
    const saved = await rawDatabase(app.mongoUrl);
    assert.equal(saved.symptom_history?.length ?? saved.symptom_records?.length, 1);
    assert.equal(saved.timeline_events.length, 1);
  });

  it('gives the next key the whole conversation', async () => {
    let calls = 0;
    ai.respond = () => (++calls === 1 ? DOWN : undefined);
    ai.requests.length = 0;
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
  });

  it('answers clearly and saves nothing when no key can answer', async () => {
    const before = (await rawDatabase(app.mongoUrl)).timeline_events.length;
    ai.respond = () => DOWN;
    const down = await symptom();
    assert.equal(down.status, 503);
    assert.equal(down.body.code, 'AI_UNAVAILABLE');
    assert.equal(
      down.body.error,
      'Svayu AI is temporarily unavailable due to provider limits. Your message has been preserved. Please try again shortly.',
    );
    assert.ok(down.body.retryAfter >= 1 && down.body.requestId);
    assert.ok(!('reply' in down.body));
    ai.respond = () => DAILY;
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const limited = await symptom();
    assert.equal(limited.status, 429);
    assert.equal(limited.body.code, 'AI_LIMIT_REACHED');
    assert.equal((await rawDatabase(app.mongoUrl)).timeline_events.length, before);
  });

  it('still answers an emergency while the AI is paused', async () => {
    const res = await app.request('POST', '/api/ai/assistant', { token, body: { message: 'heart attack' } });
    assert.equal(res.body.stage, 'emergency');
  });

  it('shows the summary to the admin only', async () => {
    assert.equal((await app.request('GET', '/api/admin/ai-health')).status, 401);
    assert.equal((await app.request('GET', '/api/admin/ai-health', { token })).status, 403);
    const admin = await signInAdmin(app);
    const res = await app.request('GET', '/api/admin/ai-health', { token: admin });
    assert.equal(res.status, 200);
    assert.equal(res.body.models[0].configuredKeys, 7);
    assert.equal(res.body.models[0].eligibleKeys, 0);
    assert.ok(res.body.models[0].projectPausedUntil);
  });

  it('logs each try with a request id, and no key or patient words anywhere', async () => {
    const lines = app.output().split('\n').filter((l) => l.includes('"ai_attempt"')).map((l) => JSON.parse(l));
    assert.ok(lines.length >= 5);
    for (const line of lines) {
      assert.match(line.key, /^KEY_(\d|MAIN)$/);
      assert.match(line.requestId, /^[0-9a-f-]{36}$/);
      assert.equal(line.model, TEXT_MODEL);
    }
    assert.equal(new Set(lines.slice(0, 3).map((l) => l.requestId)).size, 1);
    const everything = app.output() + JSON.stringify(await rawDatabase(app.mongoUrl));
    for (const text of [...SECRETS, 'test-key', 'zebra-striped']) assert.ok(!everything.includes(text), `${text} leaked`);
  });
});
