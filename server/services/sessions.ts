import crypto from 'crypto';
import { EndedSession, Session } from '../models/index.ts';
import type { UserAccount } from '../types.ts';
import { SESSION_MS, signToken, verifyToken } from './auth.ts';

const idOf = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const SEEN_EVERY_MS = 5 * 60_000;

/** A short, readable name such as "Chrome on Android". The full browser details are not kept. */
export function deviceName(userAgent = ''): string {
  const pick = (list: Array<[RegExp, string]>) => list.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = pick([
    [/Edg/, 'Edge'],
    [/OPR|Opera/, 'Opera'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari/, 'Safari'],
  ]);
  const system = pick([
    [/Android/, 'Android'],
    [/iPhone|iPad/, 'iPhone or iPad'],
    [/Windows/, 'Windows'],
    [/Mac OS/, 'Mac'],
    [/Linux/, 'Linux'],
  ]);
  return browser || system ? [browser ?? 'Browser', system].filter(Boolean).join(' on ') : 'Unknown device';
}

/** Signs a person in on one device. */
export async function openSession(user: UserAccount, device: string): Promise<string> {
  const id = crypto.randomUUID();
  const now = new Date();
  await Session.collection.insertOne({
    _id: id as never,
    userId: user.id,
    device,
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    expireAt: new Date(now.getTime() + SESSION_MS),
  });
  return signToken({ userId: user.id, role: user.role, sessionVersion: user.sessionVersion ?? 0, sessionId: id });
}

/** Signs out one session at once. Other devices of the same person stay signed in. */
export async function endSession(token: string, expiresAt: number): Promise<void> {
  const sessionId = verifyToken(token)?.sessionId;
  if (sessionId) await Session.collection.deleteOne({ _id: sessionId as never });
  // Family and admin sessions, and those opened before devices were listed, are remembered as ended instead
  else {
    await EndedSession.collection.updateOne(
      { _id: idOf(token) as never },
      { $set: { expireAt: new Date(expiresAt) } },
      { upsert: true },
    );
  }
}

export async function sessionEnded(token: string): Promise<boolean> {
  const sessionId = verifyToken(token)?.sessionId;
  if (!sessionId) {
    return Boolean(await EndedSession.collection.findOne({ _id: idOf(token) as never }, { projection: { _id: 1 } }));
  }
  const session = await Session.collection.findOne({ _id: sessionId as never });
  if (!session) return true;
  if (Date.now() - Date.parse(session.lastSeenAt) > SEEN_EVERY_MS) {
    await Session.collection.updateOne({ _id: session._id }, { $set: { lastSeenAt: new Date().toISOString() } });
  }
  return false;
}

export async function listSessions(userId: string, currentToken: string) {
  const current = verifyToken(currentToken)?.sessionId;
  const rows = await Session.collection.find({ userId, expireAt: { $gt: new Date() } }).sort({ lastSeenAt: -1 }).toArray();
  return rows.map((s) => ({
    id: String(s._id),
    device: String(s.device),
    createdAt: String(s.createdAt),
    lastSeenAt: String(s.lastSeenAt),
    current: String(s._id) === current,
  }));
}

/** Returns false when this person has no such session. */
export async function endSessionById(userId: string, id: string): Promise<boolean> {
  return (await Session.collection.deleteOne({ _id: id as never, userId })).deletedCount > 0;
}

export async function forgetSessions(userId: string): Promise<void> {
  await Session.collection.deleteMany({ userId });
}
