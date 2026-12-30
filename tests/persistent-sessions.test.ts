/** Staying signed in: refresh cookies, Remember Me, time limits, copied tokens and signing out. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { mongo } from 'mongoose';
import { ADMIN, startApp, type TestApp, TEST_SESSION_SECRET } from './helpers.ts';

const DASHBOARD = '/api/patient/dashboard';
const PASSWORD = 'Test-Passw0rd-123';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const claimsOf = (token: string) => JSON.parse(Buffer.from(token.split('.').at(-2)!, 'base64url').toString());
/** The same token as the server would have made it earlier, so that it has expired by now. */
const expired = (token: string) => {
  const body = Buffer.from(JSON.stringify({ ...claimsOf(token), exp: Date.now() - 1000 })).toString('base64url');
  const signed = `${body}.${crypto.createHmac('sha256', TEST_SESSION_SECRET).update(body).digest('base64url')}`;
  return token.startsWith('fam.') ? `fam.${signed}` : signed;
};

/** Keeps cookies as a browser does. */
class Browser {
  cookies = new Map<string, { value: string; persistent: boolean; attributes: string }>();
  app: TestApp;
  constructor(app: TestApp) {
    this.app = app;
  }
  async send(method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
    const cookie = [...this.cookies].map(([name, c]) => `${name}=${c.value}`).join('; ');
    const res = await fetch(this.app.url + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie && path.startsWith('/api/auth/') ? { Cookie: cookie } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...rest] = line.split('; ');
      const [name, value] = pair.split('=');
      const attributes = rest.join('; ');
      if (!value) this.cookies.delete(name);
      else this.cookies.set(name, { value, persistent: /Max-Age=[1-9]/.test(attributes), attributes });
    }
    return { status: res.status, body: (await res.json()) as any };
  }
  /** Closing the browser drops session cookies. */
  close() {
    for (const [name, c] of this.cookies) if (!c.persistent) this.cookies.delete(name);
  }
  /** What the page does when it opens. */
  open = async () => (await this.send('POST', '/api/auth/refresh', {})).body.sessions;
  refresh = (as: string) => this.send('POST', '/api/auth/refresh', { as });
  cookie = (kind: string) => this.cookies.get(`svayu_${kind}_session`);
}

const status = async (app: TestApp, path: string, token: string) => (await app.request('GET', path, { token })).status;

describe('staying signed in', () => {
  let app: TestApp;
  let client: mongo.MongoClient;
  const sessions = () => client.db().collection<any>('sessions');
  const change = (token: string, set: object) => sessions().updateOne({ _id: claimsOf(token).sessionId }, { $set: set });

  before(async () => {
    app = await startApp({ env: { OTP_LOG_TO_CONSOLE: 'true', NODE_ENV: 'test', DISABLE_HMR: 'true' } });
    client = await mongo.MongoClient.connect(app.mongoUrl);
  });
  after(async () => {
    await client?.close();
    await app?.stop();
  });

  const patient = async (remember?: boolean) => {
    const { email, password } = await app.registerPatient();
    const browser = new Browser(app);
    const res = await browser.send('POST', '/api/auth/login', { email, password, remember });
    assert.equal(res.status, 200);
    return { browser, email, password, token: res.body.token as string, user: res.body.user };
  };
  const registerDoctor = async (email: string) => {
    const browser = new Browser(app);
    const res = await browser.send('POST', '/api/auth/register', {
      name: 'Doctor', email, password: PASSWORD, role: 'doctor', registrationNumber: 'R-1', remember: true,
    });
    assert.equal(res.status, 201);
    return { browser, token: res.body.token as string, id: res.body.user.id as string };
  };
  const adminBrowser = async (remember = true) => {
    const browser = new Browser(app);
    const res = await browser.send('POST', '/api/auth/login', { ...ADMIN, remember });
    assert.equal(res.status, 200);
    return { browser, token: res.body.token as string };
  };

  it('signing in gives a short access token, and a refresh token only in a cookie that scripts cannot read', async () => {
    const { browser, token, user } = await patient(true);
    const life = claimsOf(token).exp - Date.now();
    assert.ok(life > 14 * MINUTE && life <= 15 * MINUTE, String(life));
    const cookie = browser.cookie('patient')!;
    assert.match(cookie.attributes, /HttpOnly/);
    assert.match(cookie.attributes, /SameSite=Strict/);
    assert.match(cookie.attributes, /Path=\/api\/auth/);
    assert.doesNotMatch(cookie.attributes, /Secure/); // Plain http while developing
    const age = Number(/Max-Age=(\d+)/.exec(cookie.attributes)![1]) * 1000;
    assert.ok(Math.abs(age - 30 * DAY) < MINUTE, String(age));

    const answer = await browser.refresh('patient');
    assert.deepEqual(answer.body.sessions.patient.user, user);
    assert.ok(!JSON.stringify(answer.body).includes(browser.cookie('patient')!.value));
    const saved = JSON.stringify(await sessions().find().toArray());
    for (const secret of [cookie.value, browser.cookie('patient')!.value, token]) assert.ok(!saved.includes(secret));
  });

  it('reloading the page keeps the person signed in, with and without Remember Me', async () => {
    for (const remember of [true, false, undefined]) {
      const { browser, user } = await patient(remember);
      const { patient: restored } = await browser.open();
      assert.equal(restored.user.id, user.id);
      assert.equal(await status(app, DASHBOARD, restored.token), 200);
    }
  });

  it('closing the browser signs the person out, unless Remember Me was on', async () => {
    const kept = await patient(true);
    kept.browser.close();
    assert.equal((await kept.browser.open()).patient.user.id, kept.user.id);
    kept.browser.close(); // Still remembered after the cookie was replaced
    assert.ok((await kept.browser.open()).patient);

    const { browser, token } = await patient(false);
    await browser.open();
    browser.close();
    assert.deepEqual(await browser.open(), {});
    const session = await sessions().findOne({ _id: claimsOf(token).sessionId });
    assert.ok(session.expireAt.getTime() - Date.now() <= DAY);
  });

  it('an expired access token is refused, and renewed with the cookie', async () => {
    const { browser, token } = await patient(true);
    assert.equal(await status(app, DASHBOARD, expired(token)), 401);
    const renewed = await browser.refresh('patient');
    assert.equal(renewed.status, 200);
    assert.equal(await status(app, DASHBOARD, renewed.body.sessions.patient.token), 200);
  });

  it('a session ends at its absolute limit, however much it was used', async () => {
    const { browser, token } = await patient(true);
    const before = await sessions().findOne({ _id: claimsOf(token).sessionId });
    await browser.refresh('patient');
    const later = await sessions().findOne({ _id: claimsOf(token).sessionId });
    assert.deepEqual(later.expireAt, before.expireAt); // Not moved by using it

    // An access token never lasts longer than its session
    await change(token, { expireAt: new Date(Date.now() + 5 * MINUTE) });
    const last = (await browser.refresh('patient')).body.sessions.patient.token;
    assert.ok(claimsOf(last).exp <= Date.now() + 5 * MINUTE);

    await change(token, { createdAt: ago(30 * DAY + MINUTE), lastSeenAt: ago(0), expireAt: new Date(Date.now() + DAY) });
    assert.equal(await status(app, DASHBOARD, last), 401);
    assert.equal((await browser.refresh('patient')).status, 401);
    assert.equal(browser.cookie('patient'), undefined);
  });

  it('a session ends when it was not used for too long, and using it counts', async () => {
    const { browser, token } = await patient(true);
    await change(token, { lastSeenAt: ago(6 * DAY) });
    assert.equal(await status(app, DASHBOARD, token), 200);
    const { lastSeenAt } = await sessions().findOne({ _id: claimsOf(token).sessionId });
    assert.ok(Date.now() - Date.parse(lastSeenAt) < MINUTE);
    await change(token, { lastSeenAt: ago(7 * DAY + MINUTE) });
    assert.equal(await status(app, DASHBOARD, token), 401);
    assert.equal((await browser.refresh('patient')).status, 401);
  });

  it('tabs that refresh together all stay signed in', async () => {
    const { browser } = await patient(true);
    const answers = await Promise.all(Array.from({ length: 5 }, () => browser.refresh('patient')));
    assert.deepEqual(answers.map((a) => a.status), [200, 200, 200, 200, 200]);
    assert.equal((await browser.refresh('patient')).status, 200);
  });

  it('a copied refresh token that is used again later ends the session', async () => {
    const { browser, token } = await patient(true);
    const thief = new Browser(app);
    thief.cookies = new Map(browser.cookies);
    const renewed = (await browser.refresh('patient')).body.sessions.patient.token;
    await change(token, { rotatedAt: Date.now() - 2 * MINUTE });
    assert.equal((await thief.refresh('patient')).status, 401);
    assert.equal((await browser.refresh('patient')).status, 401);
    assert.equal(await status(app, DASHBOARD, renewed), 401);
    assert.match(app.output(), /refresh_token_reused/);

    // Two steps back is never two tabs at once
    const other = await patient(true);
    const old = new Map(other.browser.cookies);
    await other.browser.refresh('patient');
    await other.browser.refresh('patient');
    other.browser.cookies = old;
    assert.equal((await other.browser.refresh('patient')).status, 401);
  });

  it('refuses made-up refresh tokens, and one kind of session used as another', async () => {
    const { browser, token } = await patient(true);
    const { value, ...rest } = browser.cookie('patient')!;
    const [id, generation, signature] = value.split('.');
    const attempt = async (kind: string, forged: string) => {
      const other = new Browser(app);
      other.cookies.set(`svayu_${kind}_session`, { value: forged, ...rest });
      return (await other.refresh(kind)).status;
    };
    for (const forged of ['x', `${id}.${generation}.${'x'.repeat(43)}`, `${id}.${Number(generation) + 1}.${signature}`, token]) {
      assert.equal(await attempt('patient', forged), 401);
    }
    for (const kind of ['doctor', 'admin', 'family']) assert.equal(await attempt(kind, value), 401);
    assert.equal(await status(app, DASHBOARD, value), 401); // Not an access token
    assert.equal((await browser.refresh('patient')).status, 200); // None of this ended the real session
    assert.equal((await browser.refresh('owner')).status, 400);
  });

  it('signing out ends the session and removes the cookie, also with an expired access token', async () => {
    const { browser, token } = await patient(true);
    const copy = new Map(browser.cookies);
    assert.equal((await browser.send('POST', '/api/auth/logout', { as: 'patient' }, expired(token))).status, 200);
    assert.equal(browser.cookie('patient'), undefined);
    assert.equal(await status(app, DASHBOARD, token), 401);
    browser.cookies = copy;
    assert.equal((await browser.refresh('patient')).status, 401);
    assert.equal((await browser.send('POST', '/api/auth/logout', {})).status, 401);
  });

  it('keeps browsers apart, and signing in again replaces the session of this one', async () => {
    const first = await patient(true);
    const second = new Browser(app);
    const login = () => second.send('POST', '/api/auth/login', { email: first.email, password: first.password, remember: true });
    const old = (await login()).body.token;
    const now = (await login()).body.token;
    assert.equal(await status(app, DASHBOARD, old), 401);
    const list = await app.request('GET', '/api/account/sessions', { token: now });
    assert.equal(list.body.sessions.length, 3); // Registering, the first browser and this one
    await second.send('POST', '/api/auth/logout', {}, now);
    assert.deepEqual(await second.open(), {});
    assert.equal((await first.browser.refresh('patient')).status, 200);
  });

  it('a new password keeps this browser signed in and ends the others', async () => {
    const { browser, email, password, token } = await patient(true);
    const other = new Browser(app);
    await other.send('POST', '/api/auth/login', { email, password, remember: true });
    // The cookie is only sent to /api/auth, so the answer has to set the new one
    const res = await browser.send('POST', '/api/account/password', { currentPassword: password, newPassword: 'A-brand-new-one-7' }, token);
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['token']);
    browser.close();
    assert.ok((await browser.open()).patient);
    assert.equal((await other.refresh('patient')).status, 401);
  });

  it('a disabled account cannot be refreshed', async () => {
    const { browser, user } = await patient(true);
    await client.db().collection<any>('users').updateOne({ _id: user.id }, { $set: { accountStatus: 'disabled' } });
    assert.equal((await browser.refresh('patient')).status, 401);
  });

  it('doctors stay signed in, and the role and approval come from the database', async () => {
    const { browser, token, id } = await registerDoctor('doc@example.com');
    browser.close();
    const { doctor } = await browser.open();
    assert.deepEqual([doctor.user.role, doctor.user.doctorStatus], ['doctor', 'pending']);
    assert.equal(await status(app, '/api/doctor/patients', doctor.token), 403);
    const admin = await adminBrowser();
    await app.request('PATCH', `/api/admin/doctors/${id}`, { token: admin.token, body: { status: 'approved' } });
    assert.equal(await status(app, '/api/doctor/patients', doctor.token), 200);
    const me = await browser.send('GET', '/api/auth/me', undefined, token);
    assert.deepEqual(me.body.permissions, { area: 'doctor', approved: true });
    // What the browser claims to be is ignored
    const res = await browser.send('POST', '/api/auth/refresh', { as: 'doctor', role: 'super_admin' });
    assert.equal(claimsOf(res.body.sessions.doctor.token).role, 'doctor');
    assert.equal(await status(app, '/api/admin/overview', res.body.sessions.doctor.token), 403);
  });

  it('admins stay signed in for a shorter time, also with Remember Me', async () => {
    const { browser, token } = await adminBrowser(true);
    browser.close();
    const { admin } = await browser.open();
    assert.equal(admin.user.role, 'super_admin');
    assert.equal(await status(app, '/api/admin/overview', admin.token), 200);
    const session = await sessions().findOne({ _id: claimsOf(token).sessionId });
    assert.ok(session.expireAt.getTime() - Date.now() <= 12 * HOUR);
    await change(token, { lastSeenAt: ago(31 * MINUTE) });
    assert.equal(await status(app, '/api/admin/overview', admin.token), 401);
    assert.equal((await browser.refresh('admin')).status, 401);

    const second = await adminBrowser(true);
    await change(second.token, { createdAt: ago(12 * HOUR + MINUTE), expireAt: new Date(Date.now() + HOUR) });
    assert.equal((await second.browser.refresh('admin')).status, 401);
  });

  it('family caregivers stay signed in until they are removed', async () => {
    const owner = await patient(true);
    const phone = '9100000011';
    const invited = await app.request('POST', '/api/family/members/invite', {
      token: owner.token, body: { name: 'Carer', relationship: 'Parent', phone, role: 'caregiver' },
    });
    const code = () => /OTP:? (\d{6})/.exec(app.output())?.[1];
    for (let i = 0; i < 60 && !code(); i += 1) await new Promise((r) => setTimeout(r, 50));
    const browser = new Browser(app);
    const joined = await browser.send('POST', '/api/family/otp/verify', { phone, otp: code(), remember: true });
    assert.equal(joined.status, 200);
    browser.close();
    const { family } = await browser.open();
    assert.deepEqual(family.user, { id: invited.body.member.id, name: 'Carer', role: 'caregiver' });
    assert.equal(await status(app, '/api/family/overview', family.token), 200);

    // An open stream goes on when its access token is replaced, and signing out closes it
    const { ticket } = (await app.request('POST', '/api/family/stream-ticket', { token: joined.body.token })).body;
    const stream = await fetch(`${app.url}/api/family/stream?ticket=${ticket}`);
    assert.equal(stream.status, 200);
    const closed = Promise.race([stream.text().then(() => true), new Promise((r) => setTimeout(() => r(false), 3000).unref())]);
    const kept = new Map(browser.cookies);
    await browser.send('POST', '/api/auth/logout', { as: 'family' }, family.token);
    assert.equal(await closed, true);
    browser.cookies = kept;
    assert.equal((await browser.refresh('family')).status, 401);

    // Signs in again, and is then removed by the owner
    const seen = app.output().length;
    await client.db().collection('family_otp_challenges').deleteMany({}); // No need to wait before the next code
    await app.request('POST', '/api/family/otp/send', { body: { phone } });
    const next = () => /OTP:? (\d{6})/.exec(app.output().slice(seen))?.[1];
    for (let i = 0; i < 60 && !next(); i += 1) await new Promise((r) => setTimeout(r, 50));
    assert.equal((await browser.send('POST', '/api/family/otp/verify', { phone, otp: next(), remember: true })).status, 200);
    assert.equal((await browser.refresh('family')).status, 200);
    await app.request('POST', `/api/family/members/${invited.body.member.id}/revoke`, { token: owner.token });
    assert.equal((await browser.refresh('family')).status, 401);
  });

  it('a browser has one account at a time: signing in as another ends the first', async () => {
    const { browser, token } = await patient(true);
    const copy = new Map(browser.cookies);
    await browser.send('POST', '/api/auth/login', { ...ADMIN, remember: true });
    assert.deepEqual(Object.keys(await browser.open()), ['admin']);
    assert.equal(await status(app, DASHBOARD, token), 401);
    const old = new Browser(app);
    old.cookies = copy;
    assert.equal((await old.refresh('patient')).status, 401);
    assert.equal((await browser.send('POST', '/api/auth/logout', { as: 'all' })).status, 200);
    assert.equal(browser.cookies.size, 0);
  });

  it('GET /auth/me returns the safe profile, and refuses everyone who is not signed in', async () => {
    const { token, user, browser } = await patient(true);
    const me = await browser.send('GET', '/api/auth/me', undefined, token);
    assert.deepEqual(me.body, { user, permissions: { area: 'patient' } });
    assert.equal((await browser.send('GET', '/api/auth/me')).status, 401); // The cookie alone opens nothing
    assert.equal((await browser.send('GET', '/api/auth/me', undefined, expired(token))).status, 401);
    const { token: admin } = await adminBrowser();
    assert.equal((await browser.send('GET', '/api/auth/me', undefined, admin)).body.user.role, 'super_admin');
  });

  it('another website cannot use the cookie', async () => {
    const { browser } = await patient(true);
    for (const path of ['/api/auth/refresh', '/api/auth/logout']) {
      const res = await browser.send('POST', path, {}, undefined, { Origin: 'https://evil.example' });
      assert.equal(res.status, 403);
    }
    assert.equal((await browser.refresh('patient')).status, 200);
  });

  it('accepts sessions from before this change until they expire', async () => {
    const { token } = await patient(true);
    const { sessionId } = claimsOf(token);
    await sessions().updateOne({ _id: sessionId }, {
      $unset: { audience: '', remember: '', generation: '', rotatedAt: '', sessionVersion: '' },
      $set: { expireAt: new Date(Date.now() + HOUR) },
    });
    assert.equal(await status(app, DASHBOARD, token), 200);
  });
});

describe('session settings', () => {
  it('uses the lengths from the settings, and Secure cookies in production', async () => {
    const app = await startApp({
      env: { ACCESS_TOKEN_EXPIRES_IN: '2m', USER_SESSION_EXPIRES_IN: '3d', USER_SESSION_IDLE_TIMEOUT: '1h', ADMIN_SESSION_EXPIRES_IN: '2h' },
    });
    try {
      const { email, password } = await app.registerPatient();
      const browser = new Browser(app);
      const { body } = await browser.send('POST', '/api/auth/login', { email, password, remember: true });
      assert.ok(claimsOf(body.token).exp <= Date.now() + 2 * MINUTE);
      const { attributes } = browser.cookie('patient')!;
      assert.match(attributes, /Secure/);
      assert.match(attributes, /HttpOnly/);
      assert.doesNotMatch(attributes, /Domain/);
      assert.equal(/Max-Age=(\d+)/.exec(attributes)![1].slice(0, 4), '2591'); // 3 days, less a moment
      await browser.send('POST', '/api/auth/login', { ...ADMIN, remember: true });
      const adminAge = Number(/Max-Age=(\d+)/.exec(browser.cookie('admin')!.attributes)![1]);
      assert.ok(adminAge <= 7200 && adminAge > 7100);
    } finally {
      await app.stop();
    }
  });

  it('refuses to start with a length it cannot read', async () => {
    await assert.rejects(startApp({ env: { USER_SESSION_EXPIRES_IN: 'forever' } }), /USER_SESSION_EXPIRES_IN must be a length of time/);
  });
});
