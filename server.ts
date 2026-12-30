import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import type { Server } from 'http';
import path from 'path';
import { createApp } from './server/app.ts';
import { checkEnvironment } from './server/config.ts';
import { connectDatabase, disconnectDatabase } from './server/database/connection.ts';
import { ensureIndexes } from './server/database/indexes.ts';
import { closeAllFamilyStreams, startFamilyDispatcher } from './server/family.ts';
import { startPushDispatcher } from './server/push.ts';
import { checkEncryptionKey, seedReferenceData } from './server/services/startup.ts';
import { bootstrapSuperAdmin } from './server/services/superAdmin.ts';
import { deleteQueuedFiles } from './server/services/uploads.ts';
import { errorFields, logger } from './server/utils/logger.ts';

const PORT = Number(process.env.PORT || 3000);
const FILE_CLEANUP_MS = 10 * 60_000;
const SHUTDOWN_LIMIT_MS = 10_000;

/** The built app in production, or Vite's live-reloading one during development. */
async function serveFrontend(app: express.Express) {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
    return;
  }
  const distDir = path.resolve(import.meta.dirname, 'dist');
  if (!fs.existsSync(distDir)) {
    logger.warn('frontend_not_built', { note: 'Run "npm run build" to serve the app itself.' });
    return;
  }
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

function stopCleanlyWhenAsked(server: Server) {
  let stopping = false;
  const stop = (reason: string, exitCode: number) => {
    if (stopping) return;
    stopping = true;
    logger.info('stopping', { reason });
    setTimeout(() => process.exit(exitCode || 1), SHUTDOWN_LIMIT_MS).unref();
    // Answers that are under way are finished first
    server.close(async () => {
      await disconnectDatabase().catch(() => {});
      process.exit(exitCode);
    });
    closeAllFamilyStreams();
    server.closeIdleConnections();
  };
  process.on('SIGTERM', () => stop('SIGTERM', 0));
  process.on('SIGINT', () => stop('SIGINT', 0));
  for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
    process.on(event, (err) => {
      logger.error(event, errorFields(err));
      stop(event, 1);
    });
  }
}

async function start() {
  const { errors, warnings } = checkEnvironment();
  if (errors.length > 0) throw new Error(`Please fix these settings in .env (see .env.example):\n- ${errors.join('\n- ')}`);
  for (const note of warnings) logger.warn('setting_missing', { note });

  // Requests are accepted only once the database is known to work
  await connectDatabase(process.env.MONGO_URL!.trim());
  await ensureIndexes();
  await checkEncryptionKey();
  await seedReferenceData();
  await bootstrapSuperAdmin();

  const app = createApp();
  await serveFrontend(app);
  const server = app.listen(PORT, '0.0.0.0', () => {
    startFamilyDispatcher();
    startPushDispatcher();
    setInterval(deleteQueuedFiles, FILE_CLEANUP_MS).unref();
    void deleteQueuedFiles();
    logger.info('started', { port: PORT });
    console.log(`Svayu server running on http://localhost:${PORT}`);
  });
  server.on('error', (err) => {
    logger.error('could_not_listen', { port: PORT, ...errorFields(err) });
    process.exit(1);
  });
  stopCleanlyWhenAsked(server);
}

start().catch((err) => {
  console.error(`[Svayu] The server did not start. ${err instanceof Error ? err.message : ''}`);
  process.exit(1);
});
