import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mongo } from 'mongoose';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const TEST_KEY = 'test-encryption-key-not-for-production';
export const TEST_SESSION_SECRET = 'test-session-secret-not-for-production';

export const ADMIN = { email: 'svayuadmin2026@gmail.com', password: 'Only-For-These-Tests-1' };
/** Makes the Super Admin when a test server starts. */
export const BOOTSTRAP = {
  SVAYU_BOOTSTRAP_ADMIN_ENABLED: 'true',
  SVAYU_BOOTSTRAP_ADMIN_EMAIL: ADMIN.email,
  SVAYU_BOOTSTRAP_ADMIN_PASSWORD: ADMIN.password,
};
export async function signInAdmin(app: Pick<TestApp, 'request'>): Promise<string> {
  const { status, body } = await app.request('POST', '/api/auth/login', { body: ADMIN });
  if (status !== 200) throw new Error(`Admin sign-in failed: ${status} ${JSON.stringify(body)}`);
  return body.token;
}

/**
 * Windows ends a process at once instead of delivering SIGTERM. This lets a test ask the real server to
 * stop through a message, so its clean shutdown runs on every system.
 */
const STOP_ON_MESSAGE = `data:text/javascript,${encodeURIComponent(
  "process.on('message', (m) => m === 'stop' && process.emit('SIGTERM')); process.channel?.unref();",
)}`;

/** A new, empty database for one test file. */
export function newDatabaseUrl(): string {
  const base = process.env.TEST_MONGO_URL;
  if (!base) throw new Error('Run the tests with "npm test", which starts a MongoDB for them.');
  const url = new URL(base);
  url.pathname = `/svayu_test_${crypto.randomBytes(6).toString('hex')}`;
  return url.toString();
}

export async function dropDatabase(url: string): Promise<void> {
  const client = await mongo.MongoClient.connect(url);
  await client.db().dropDatabase();
  await client.close();
}

/** Every record as it is saved in MongoDB, so that a test can check nothing private is readable there. */
export async function rawDatabase(url: string): Promise<Record<string, any[]>> {
  const client = await mongo.MongoClient.connect(url);
  const names = (await client.db().listCollections().toArray()).map((c) => c.name);
  const all = await Promise.all(names.map(async (n) => [n, await client.db().collection(n).find().toArray()]));
  await client.close();
  return Object.fromEntries(all);
}

export interface FakeAi {
  url: string;
  /** Request bodies received, in order. */
  requests: Array<{ model?: string }>;
  /** Object returned to the app as the model's JSON answer. */
  answer: unknown;
  /** The API key of each request, in order. */
  keys: string[];
  /** The most requests that were open together. */
  mostAtOnce: number;
  /** Answers with something else than `answer`, such as an error. Returning nothing gives the usual answer. */
  respond?: (key: string) => { status: number; body?: unknown; headers?: Record<string, string>; delayMs?: number } | 'hang_up' | undefined;
  close: () => Promise<void>;
}

/** Local stand-in for the Gemini API, so no test ever reaches Google. */
export async function startFakeAi(): Promise<FakeAi> {
  let open = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const key = String(req.headers['x-goog-api-key'] ?? '');
      fake.requests.push(JSON.parse(body || '{}'));
      fake.keys.push(key);
      fake.mostAtOnce = Math.max(fake.mostAtOnce, ++open);
      res.on('close', () => (open -= 1));
      const special = fake.respond?.(key);
      if (special === 'hang_up') return req.socket.destroy();
      const usual = {
        id: 'test-interaction',
        status: 'completed',
        steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(fake.answer) }] }],
      };
      setTimeout(() => {
        res.writeHead(special?.status ?? 200, { 'Content-Type': 'application/json', ...special?.headers });
        res.end(JSON.stringify(special?.body ?? usual));
      }, special?.delayMs ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const fake: FakeAi = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests: [],
    keys: [],
    mostAtOnce: 0,
    answer: {},
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  return fake;
}

export async function freePort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

export interface TestApp {
  request: (
    method: string,
    route: string,
    options?: { body?: unknown; token?: string },
  ) => Promise<{ status: number; body: any }>;
  /** Registers a new patient and returns their session token. */
  registerPatient: () => Promise<{ token: string; email: string; password: string }>;
  url: string;
  mongoUrl: string;
  /** Everything the server has printed. */
  output: () => string;
  /** Resolves with the server's exit code. */
  stop: (options?: { keepDatabase?: boolean }) => Promise<number | null>;
}

/**
 * Runs the real server with its own empty database, in an empty temporary folder. It reads .env from
 * that folder, so the project's own data and secrets are never touched.
 */
export async function startApp(
  options: { aiUrl?: string; mongoUrl?: string; env?: Record<string, string> } = {},
): Promise<TestApp> {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'svayu-test-'));
  const port = await freePort();
  const mongoUrl = options.mongoUrl ?? newDatabaseUrl();
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    // Windows needs these to start a process and find its temp folder.
    SystemRoot: process.env.SystemRoot,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    NODE_ENV: 'production', // skips the Vite dev server
    PORT: String(port),
    MONGO_URL: mongoUrl,
    SESSION_SECRET: TEST_SESSION_SECRET,
    HEALTH_DATA_ENCRYPTION_KEY: TEST_KEY,
    ...BOOTSTRAP,
    ...options.env,
  };
  if (options.aiUrl) {
    env.GEMINI_API_KEY = 'test-key';
    env.GOOGLE_GEMINI_BASE_URL = options.aiUrl;
  }

  const child: ChildProcess = spawn(
    process.execPath,
    ['--import', STOP_ON_MESSAGE, '--import', import.meta.resolve('tsx'), path.join(ROOT, 'server.ts')],
    { cwd, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
  );
  let output = '';
  child.stdout?.on('data', (chunk) => (output += chunk));
  child.stderr?.on('data', (chunk) => (output += chunk));

  const base = `http://127.0.0.1:${port}`;
  const stop: TestApp['stop'] = async ({ keepDatabase = false } = {}) => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      if (child.connected) child.send('stop');
      else child.kill();
      await exited;
    }
    fs.rmSync(cwd, { recursive: true, force: true });
    if (!keepDatabase) await dropDatabase(mongoUrl);
    return child.exitCode;
  };

  const deadline = Date.now() + 30_000;
  for (;;) {
    const ready = await fetch(`${base}/api/health`).then(
      (r) => r.ok,
      () => false,
    );
    if (ready) break;
    if (child.exitCode !== null || Date.now() > deadline) {
      const portTaken = output.includes('EADDRINUSE');
      await stop({ keepDatabase: portTaken });
      // Another test took the free port first, so try again with a new one
      if (portTaken) return startApp({ ...options, mongoUrl });
      throw new Error(`Server did not start:\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const request: TestApp['request'] = async (method, route, { body, token } = {}) => {
    const res = await fetch(base + route, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    try {
      return { status: res.status, body: JSON.parse(text) };
    } catch {
      return { status: res.status, body: text };
    }
  };

  let patients = 0;
  const registerPatient: TestApp['registerPatient'] = async () => {
    const email = `patient${++patients}@example.com`;
    const password = 'Test-Passw0rd-123';
    const res = await request('POST', '/api/auth/register', {
      body: { name: `Test Patient ${patients}`, email, password },
    });
    if (res.status !== 201) throw new Error(`Register failed: ${res.status} ${JSON.stringify(res.body)}`);
    return { token: res.body.token, email, password };
  };

  return { request, registerPatient, url: base, mongoUrl, output: () => output, stop };
}
