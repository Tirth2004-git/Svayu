import crypto from 'crypto';
import { EndedSession } from '../models/index.ts';

const idOf = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** Signs out one session at once. Other devices of the same person stay signed in. */
export async function endSession(token: string, expiresAt: number): Promise<void> {
  await EndedSession.collection.updateOne(
    { _id: idOf(token) as never },
    { $set: { expireAt: new Date(expiresAt) } },
    { upsert: true },
  );
}

export async function sessionEnded(token: string): Promise<boolean> {
  return Boolean(await EndedSession.collection.findOne({ _id: idOf(token) as never }, { projection: { _id: 1 } }));
}
