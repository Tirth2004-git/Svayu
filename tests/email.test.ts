/** Email through Brevo: registration, verification, password reset and family invitations. Nothing leaves this computer. */
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { parseSender } from '../server/config.ts';
import { invitationEmail, registrationEmail, safeName } from '../server/utils/emailTemplates.ts';
import { rawDatabase, startApp, type TestApp } from './helpers.ts';

const KEY = 'xkeysib-test-key';
const PASSWORD = 'Test-Passw0rd-123';

interface Mail { key?: string; sender: { name: string; email: string }; to: Array<{ email: string }>; subject: string; htmlContent: string; textContent: string; tags: string[] }

async function fakeBrevo() {
  const mails: Mail[] = [];
  const fake = { mails, status: 201, body: { messageId: '<1@test>' } as object, url: '', close: () => server.close() };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      mails.push({ ...JSON.parse(body), key: req.headers['api-key'] });
      res.writeHead(fake.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(fake.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return fake;
}
type Fake = Awaited<ReturnType<typeof fakeBrevo>>;

const emailEnv = (fake: Fake, more = {}) => ({
  NODE_ENV: 'test',
  DISABLE_HMR: 'true',
  EMAIL_PROVIDER: 'brevo',
  BREVO_API_KEY: KEY,
  EMAIL_FROM: 'Svayu Care <hello@svayu.example>',
  APP_URL: 'https://svayu.example',
  TEST_BREVO_URL: fake.url,
  ...more,
});
const codeIn = (mail?: Mail) => /\b(\d{6})\b/.exec(mail?.textContent ?? '')?.[1] ?? '';
const other = (code: string) => (code === '000000' ? '000001' : '000000');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** For emails that are sent after the answer. */
async function mailCount(fake: Fake, n: number) {
  for (let i = 0; i < 100 && fake.mails.length < n; i += 1) await wait(50);
  await wait(150);
  assert.equal(fake.mails.length, n);
}

describe('registration by email', () => {
  let fake: Fake;
  let app: TestApp;
  const post = (path: string, body: object) => app.request('POST', path, { body });
  const register = (email: string) => post('/api/auth/register', { name: 'Asha', email, password: PASSWORD });
  const verify = (email: string, registrationId: string, code: string) => post('/api/auth/register/verify', { email, registrationId, code });
  before(async () => {
    fake = await fakeBrevo();
    app = await startApp({ env: emailEnv(fake) });
  });
  after(async () => {
    await app?.stop();
    fake.close();
  });

  it('makes an account only after the right code, once', async () => {
    const email = 'asha@example.com';
    const started = await register(email);
    assert.deepEqual([started.status, started.body.verificationRequired, started.body.token], [202, true, undefined]);
    const mail = fake.mails.at(-1)!;
    const code = codeIn(mail);
    assert.deepEqual([mail.key, mail.sender, mail.to], [KEY, { name: 'Svayu Care', email: 'hello@svayu.example' }, [{ email }]]);
    assert.ok(mail.htmlContent.includes(code) && mail.htmlContent.includes('5 minutes'));
    assert.ok(!JSON.stringify(started.body).includes(code));

    const raw = await rawDatabase(app.mongoUrl);
    assert.ok(raw.users.every((u) => u.role === 'super_admin')); // Only the one made at the start
    const [pending] = raw.pending_registrations;
    assert.ok(pending.codeHash && !JSON.stringify(raw.pending_registrations).match(new RegExp(`"${code}"|asha|${started.body.registrationId}`)));
    const signIn = () => post('/api/auth/login', { email, password: PASSWORD });
    assert.equal((await signIn()).status, 401);

    const { registrationId } = started.body;
    const wrong = await verify(email, registrationId, other(code));
    assert.deepEqual([wrong.status, wrong.body.attemptsLeft, wrong.body.token], [403, 4, undefined]);
    assert.equal((await verify(email, 'x'.repeat(43), code)).status, 400); // Someone else's registration
    const both = await Promise.all([verify(email, registrationId, code), verify(email, registrationId, code)]);
    assert.equal(both.filter((r) => r.status === 201).length, 1);
    const { token } = both.find((r) => r.status === 201)!.body;
    assert.equal((await app.request('GET', '/api/account/email', { token })).body.verified, true);
    assert.equal((await signIn()).status, 200);
    assert.equal((await register(email)).status, 409);
    assert.equal((await rawDatabase(app.mongoUrl)).pending_registrations.length, 0);
  });

  it('sends one email for several taps, and says how long to wait', async () => {
    const seen = fake.mails.length;
    const all = await Promise.all([1, 2, 3, 4].map(() => register('taps@example.com')));
    assert.deepEqual(all.map((r) => r.status).sort(), [202, 429, 429, 429]);
    assert.equal(fake.mails.length, seen + 1);
    const again = await post('/api/auth/register/resend', { email: 'taps@example.com', registrationId: all.find((r) => r.status === 202)!.body.registrationId });
    assert.equal(again.status, 429);
    assert.ok(again.body.retryAfter > 50 && again.body.retryAfter <= 60);
    assert.equal(fake.mails.length, seen + 1);
  });

  it('stops after five wrong codes, also when they come together', async () => {
    const { body } = await register('guess@example.com');
    const code = codeIn(fake.mails.at(-1));
    const tries = await Promise.all(Array.from({ length: 9 }, () => verify('guess@example.com', body.registrationId, other(code))));
    assert.equal(tries.filter((r) => r.status === 403).length, 5);
    const right = await verify('guess@example.com', body.registrationId, code);
    assert.deepEqual([right.status, right.body.token], [400, undefined]);
  });
});

describe('new codes and expiry', () => {
  it('a new code replaces the old one, and codes expire', async () => {
    const fake = await fakeBrevo();
    const app = await startApp({ env: emailEnv(fake, { TEST_COOLDOWN_MS: '200', TEST_CODE_MS: '2500' }) });
    try {
      const email = 'late@example.com';
      const post = (path: string, body: object) => app.request('POST', path, { body });
      const { registrationId } = (await post('/api/auth/register', { name: 'Late', email, password: PASSWORD })).body;
      const verify = (code: string) => post('/api/auth/register/verify', { email, registrationId, code });
      const first = codeIn(fake.mails[0]);
      await wait(2700);
      assert.equal((await verify(first)).status, 400); // Expired
      assert.equal((await post('/api/auth/register/resend', { email, registrationId })).status, 200);
      const second = codeIn(fake.mails[1]);
      if (first !== second) assert.equal((await verify(first)).status, 403);
      assert.equal((await verify(second)).status, 201);
    } finally {
      await app.stop();
      fake.close();
    }
  });
});

describe('when Brevo refuses', () => {
  it('says so, never repeats by itself, and keeps private details out of the log', async () => {
    const fake = await fakeBrevo();
    const app = await startApp({ env: emailEnv(fake) });
    const register = (email: string) => app.request('POST', '/api/auth/register', { body: { name: 'Bela', email, password: PASSWORD } });
    try {
      Object.assign(fake, { status: 400, body: { code: 'invalid_parameter', message: 'bela@example.com is wrong' } });
      assert.equal((await register('bela@example.com')).status, 502);
      assert.equal(fake.mails.length, 1);
      fake.status = 201; // Nothing went out, so there is no waiting time
      assert.equal((await register('bela@example.com')).status, 202);
      Object.assign(fake, { status: 401, body: { code: 'unauthorized', message: 'Key not found' } });
      assert.equal((await register('chetan@example.com')).status, 502);
      const asked = fake.mails.length;
      fake.status = 201;
      assert.equal((await register('dina@example.com')).status, 503); // Not asked again straight away
      assert.equal((await app.request('POST', '/api/auth/forgot-password', { body: { email: 'x@example.com' } })).status, 503);
      assert.equal(fake.mails.length, asked);
      assert.match(app.output(), /invalid_parameter/);
      const private_ = [KEY, 'bela@', 'chetan@', ...fake.mails.map(codeIn)];
      for (const text of private_) assert.ok(!app.output().includes(text), 'private detail in the log');
    } finally {
      await app.stop();
      fake.close();
    }
  });

  it('stops at the daily limit without asking Brevo', async () => {
    const fake = await fakeBrevo();
    const app = await startApp({ env: emailEnv(fake, { EMAIL_DAILY_LIMIT: '2' }) });
    try {
      const results = await Promise.all(['a', 'b', 'c', 'd'].map((n) => app.request('POST', '/api/auth/register', { body: { name: 'Name', email: `${n}@example.com`, password: PASSWORD } })));
      assert.equal(results.filter((r) => r.status === 202).length, 2);
      assert.equal(fake.mails.length, 2);
    } finally {
      await app.stop();
      fake.close();
    }
  });

  it('a wrong setup stops a production server, and a missing key never skips verification', async () => {
    const base = { EMAIL_PROVIDER: 'brevo', EMAIL_FROM: 'a@example.com', APP_URL: 'https://svayu.example' };
    await assert.rejects(startApp({ env: base }), /BREVO_API_KEY missing/);
    await assert.rejects(startApp({ env: { ...base, BREVO_API_KEY: KEY, APP_URL: 'http://svayu.example' } }), /must start with https/);
    await assert.rejects(startApp({ env: { ...base, BREVO_API_KEY: 'xsmtpsib-x' } }), /holds an SMTP key/);
    const app = await startApp({ env: { ...base, NODE_ENV: 'test', DISABLE_HMR: 'true' } });
    try {
      const res = await app.request('POST', '/api/auth/register', { body: { name: 'Name', email: 'a@example.com', password: PASSWORD } });
      assert.equal(res.status, 503);
      assert.ok((await rawDatabase(app.mongoUrl)).users.every((u) => u.role === 'super_admin'));
    } finally {
      await app.stop();
    }
  });
});

describe('reset and family emails', () => {
  let fake: Fake;
  let app: TestApp;
  let owner: string;
  const call = (method: string, path: string, token?: string, body?: object) => app.request(method, path, { token, body });
  before(async () => {
    fake = await fakeBrevo();
    app = await startApp({ env: emailEnv(fake) });
    const body = { name: 'Owner <b>x</b> evil.com', email: 'owner@example.com', password: PASSWORD };
    const { registrationId } = (await call('POST', '/api/auth/register', undefined, body)).body;
    const code = codeIn(fake.mails.at(-1));
    owner = (await call('POST', '/api/auth/register/verify', undefined, { email: body.email, registrationId, code })).body.token;
    assert.ok(owner);
  });
  after(async () => {
    await app?.stop();
    fake.close();
  });

  it('emails one reset link that works once, and nothing to unknown addresses', async () => {
    const seen = fake.mails.length;
    const ask = (email: string) => call('POST', '/api/auth/forgot-password', undefined, { email });
    const answers = [await ask('owner@example.com'), await ask('owner@example.com'), await ask('nobody@example.com')];
    assert.ok(answers.every((a) => a.status === 200 && JSON.stringify(a.body) === JSON.stringify(answers[0].body)));
    await mailCount(fake, seen + 1);
    const token = /https:\/\/svayu\.example\/#reset=(\S+)/.exec(fake.mails.at(-1)!.textContent)![1];
    const reset = () => call('POST', '/api/auth/reset-password', undefined, { token, password: 'Another-Passw0rd-9' });
    assert.deepEqual([(await reset()).status, (await reset()).status], [200, 400]);
    owner = (await call('POST', '/api/auth/login', undefined, { email: 'owner@example.com', password: 'Another-Passw0rd-9' })).body.token;
    assert.ok(owner);
  });

  it('invites by email, and lets the person join only with their code', async () => {
    const seen = fake.mails.length;
    const email = 'ba@example.com';
    const invite = (extra: object) => call('POST', '/api/family/members/invite', owner, { name: 'Ba', relationship: 'Mother', ...extra });
    const invited = await invite({ email: ' Ba@Example.com ' });
    assert.deepEqual([invited.status, invited.body.emailSent, invited.body.member.phoneMasked], [201, true, 'b•••@example.com']);
    assert.equal((await invite({ email })).status, 409);
    assert.equal((await invite({ email, phone: '9000000001' })).status, 400);
    const mail = fake.mails.at(-1)!;
    assert.deepEqual([fake.mails.length, mail.to, codeIn(mail)], [seen + 1, [{ email }], '']);
    assert.ok(mail.htmlContent.includes('https://svayu.example/#family') && !/<b>|evil\.com/.test(mail.htmlContent + mail.textContent));

    const send = (to: string) => call('POST', '/api/family/otp/send', undefined, { email: to });
    const [known, unknown] = [await send(email), await send('stranger@example.com')];
    assert.deepEqual([known.status, known.body], [200, unknown.body]);
    await mailCount(fake, seen + 2);
    assert.deepEqual([(await send(email)).status, (await send('stranger@example.com')).status], [429, 429]);
    const code = codeIn(fake.mails.at(-1));
    const verify = (otp: string) => call('POST', '/api/family/otp/verify', undefined, { email, otp });
    assert.equal((await verify(other(code))).status, 401);
    const joined = await verify(code);
    assert.deepEqual([joined.status, joined.body.member.status], [200, 'active']);
    assert.equal((await verify(code)).status, 401);
    const raw = JSON.stringify((await rawDatabase(app.mongoUrl)).family_members);
    assert.ok(!raw.includes('ba@example.com'));
    assert.equal((await call('POST', `/api/family/members/${joined.body.member.id}/resend-invite`, owner)).status, 409);
  });

  it('an invitation that failed is reported and can be sent again', async () => {
    fake.status = 400;
    const invited = await call('POST', '/api/family/members/invite', owner, { name: 'Dada', relationship: 'Father', email: 'dada@example.com' });
    assert.deepEqual([invited.status, invited.body.emailSent], [201, false]);
    fake.status = 201;
    const path = `/api/family/members/${invited.body.member.id}/resend-invite`;
    assert.equal((await call('POST', path, owner)).status, 200);
    assert.equal((await call('POST', path, owner)).status, 429);
  });
});

describe('templates and sender', () => {
  it('cannot be used to carry a link or HTML', () => {
    assert.equal(safeName('Win <a href="//x.io">http://x.io</a>'), 'Win a href x. io http x. io a');
    const mail = invitationEmail('<script>', 'https://a.example/?a=1&b="2"');
    assert.ok(!mail.html.includes('<script>') && mail.html.includes('a=1&amp;b=&quot;2&quot;'));
    const { html, text } = registrationEmail('123456', 300_000);
    assert.ok(html.includes('Svayu') && text.includes('123456') && text.includes('5 minutes'));
  });
  it('reads the sender', () => {
    assert.deepEqual(parseSender('Svayu <a@b.in>'), { name: 'Svayu', email: 'a@b.in' });
    assert.deepEqual(parseSender('a@b.in'), { name: 'Svayu', email: 'a@b.in' });
    for (const bad of ['', 'Svayu', 'Svayu <a@b>', '<>']) assert.equal(parseSender(bad), null);
  });
});
