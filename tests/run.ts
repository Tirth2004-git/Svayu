/**
 * Starts a private MongoDB for the tests, runs them, and stops it again.
 *
 *   npm test                                 Every test
 *   npm test -- tests/uploads.test.ts        Only some files
 *
 * The first run downloads a MongoDB server (once). To use one you already run instead, set
 * TEST_MONGO_URL to it. Never point that at real data: tests create and delete databases there.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

const dir = import.meta.dirname;
const chosen = process.argv.slice(2);
const files =
  chosen.length > 0
    ? chosen
    : fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.test.ts'))
        .map((f) => path.join(dir, f));

let own: MongoMemoryReplSet | undefined;
let url = process.env.TEST_MONGO_URL;
if (!url) {
  // A replica set, like Atlas, so that transactions are tested too
  own = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  url = own.getUri();
}
const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), '--test', ...files], {
  stdio: 'inherit',
  env: { ...process.env, TEST_MONGO_URL: url },
});
child.once('exit', async (code) => {
  await own?.stop();
  process.exit(code ?? 1);
});
