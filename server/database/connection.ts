import mongoose from 'mongoose';
import { logger } from '../utils/logger.ts';

let transactionsSupported = false;
let closing = false;

/** Connects once at startup. Rejects, without revealing the address or password, when MongoDB is unreachable. */
export async function connectDatabase(url: string): Promise<void> {
  mongoose.set('strictQuery', 'throw');
  mongoose.set('sanitizeFilter', false); // Every filter is built by server code from validated values
  try {
    await mongoose.connect(url, {
      autoIndex: false, // Indexes are created explicitly in indexes.ts
      autoCreate: false,
      maxPoolSize: 20,
      minPoolSize: 1,
      maxIdleTimeMS: 60_000,
      serverSelectionTimeoutMS: 10_000,
      retryWrites: true,
      writeConcern: { w: 'majority' },
      appName: 'svayu',
    });
  } catch (err) {
    throw new Error(`Could not connect to MongoDB (${describeConnectionError(err)}).`);
  }
  mongoose.connection.on('disconnected', () => {
    if (!closing) logger.error('database_disconnected');
  });
  mongoose.connection.on('reconnected', () => logger.info('database_reconnected'));

  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  transactionsSupported = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  if (!transactionsSupported) {
    logger.warn('database_without_transactions', {
      note: 'This MongoDB is not a replica set, so changes to several records are saved one by one. Atlas supports transactions.',
    });
  }
}

/** The driver's own messages can include host names, so only the kind of failure is passed on. */
function describeConnectionError(err: unknown): string {
  const text = err instanceof Error ? `${err.name} ${err.message}` : '';
  // Atlas ends the secure connection at once when the caller's IP address is not on its list
  if (/tlsv1 alert|SSL alert|whitelist|IP address/i.test(text)) {
    return 'the server refused this computer; on Atlas, add its IP address under Network Access';
  }
  if (/auth/i.test(text)) return 'the user name or password was refused';
  if (/ENOTFOUND|querySrv|EAI_AGAIN/i.test(text)) return 'the server address was not found';
  if (/Invalid (scheme|connection string)|\bURI\b/i.test(text)) return 'MONGO_URL is not a valid MongoDB address';
  return 'the server did not answer; on Atlas, check Network Access and that the cluster is running';
}

export function canUseTransactions(): boolean {
  return transactionsSupported;
}

export async function isDatabaseReady(): Promise<boolean> {
  if (mongoose.connection.readyState !== 1) return false;
  try {
    await mongoose.connection.db!.command({ ping: 1 }, { timeoutMS: 2000 });
    return true;
  } catch {
    return false;
  }
}

export async function disconnectDatabase(): Promise<void> {
  closing = true;
  await mongoose.disconnect();
}
