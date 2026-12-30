import crypto from 'crypto';
import type { Request } from 'express';
import { EndedSession, Session } from '../models/index.ts';
import { logger } from '../utils/logger.ts';
import { sessionIdOf, signatureMatches, signBody } from './auth.ts';
import { accessTokenMs, type Audience, sessionLimits } from './sessionPolicy.ts';

const idOf = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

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

/** The device somebody signs in on, and whether it stays signed in when the browser is closed. */
export interface Device {
  name: string;
  remember: boolean;
}

export const deviceOf = (req: Request): Device => ({
  name: deviceName(req.headers['user-agent']),
  remember: req.body?.remember === true,
});

export interface SessionRecord {
  _id: string;
  userId: string;
  /** Missing on sessions from before there were refresh tokens. */
  audience?: Audience;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  expireAt: Date;
  remember: boolean;
  generation: number;
  rotatedAt: number;
  sessionVersion?: number;
  memberId?: string;
}

/** What the browser is given. Only routes handle it: the refresh token goes into a cookie and never into an answer. */
export interface OpenedSession {
  audience: Audience;
  refreshToken: string;
  expiresAt: number;
  remember: boolean;
}

const sessions = () => Session.collection as unknown as import('mongoose').mongo.Collection<SessionRecord>;

/** Two tabs, or a page that is reloaded at once, can send the same token twice. Later than this, it was copied. */
const REPLAY_GRACE_MS = 60_000;

/** Signed, so an old one is recognised without keeping it. It is no use without the matching record. */
const refreshBody = (id: string, generation: number) => `${id}.${generation}`;
function refreshToken({ _id, generation }: Pick<SessionRecord, '_id' | 'generation'>): string {
  const body = refreshBody(_id, generation);
  return `${body}.${signBody(`refresh:${body}`)}`;
}

function readRefreshToken(token: string): { id: string; generation: number } | null {
  const [id, generation, signature, extra] = token.split('.');
  if (!signature || extra !== undefined || !signatureMatches(`refresh:${id}.${generation}`, signature)) return null;
  return { id, generation: Number(generation) };
}

const opened = (s: SessionRecord): OpenedSession => ({
  audience: s.audience!,
  refreshToken: refreshToken(s),
  expiresAt: s.expireAt.getTime(),
  remember: s.remember,
});

/** An access token never outlives its session. */
export const accessExpiry = (session: SessionRecord) => Math.min(Date.now() + accessTokenMs(), session.expireAt.getTime());

/** Too old, or not used for too long. MongoDB also deletes old records, but not at the exact moment. */
function isOver(s: SessionRecord): boolean {
  const { totalMs, idleMs } = sessionLimits(s.audience ?? 'patient', s.remember);
  const now = Date.now();
  // Counted again from the start, so a shorter setting also applies to sessions that are open already
  const end = s.audience ? Math.min(s.expireAt.getTime(), Date.parse(s.createdAt) + totalMs) : s.expireAt.getTime();
  return end <= now || Date.parse(s.lastSeenAt) + idleMs <= now;
}

/** Signs a person in on one device. */
export async function openSession(
  who: { userId: string; audience: Audience } & Pick<SessionRecord, 'sessionVersion' | 'memberId'>,
  { name, remember }: Device,
): Promise<{ record: SessionRecord; opened: OpenedSession }> {
  const now = new Date();
  const record: SessionRecord = {
    _id: crypto.randomUUID(),
    ...who,
    device: name,
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    expireAt: new Date(now.getTime() + sessionLimits(who.audience, remember).totalMs),
    remember,
    generation: 1,
    rotatedAt: now.getTime(),
  };
  await sessions().insertOne(record, { ignoreUndefined: true });
  return { record, opened: opened(record) };
}

/** Accepts a refresh token once and replaces it. A token that was replaced earlier ends the session for everyone. */
export async function useRefreshToken(token: string, audience: Audience): Promise<{ record: SessionRecord; opened: OpenedSession } | null> {
  const given = readRefreshToken(token);
  if (!given) return null;
  const now = Date.now();
  let record = await sessions().findOne({ _id: given.id, audience });
  if (!record) return null;
  if (isOver(record)) {
    await sessions().deleteOne({ _id: given.id });
    return null;
  }
  if (record.generation === given.generation) {
    const replaced = await sessions().findOneAndUpdate(
      { _id: given.id, generation: given.generation },
      { $set: { generation: given.generation + 1, rotatedAt: now, lastSeenAt: new Date(now).toISOString() } },
      { returnDocument: 'after' },
    );
    if (replaced) return { record: replaced, opened: opened(replaced) };
    record = await sessions().findOne({ _id: given.id }); // Another tab was a moment earlier
    if (!record) return null;
  }
  if (record.generation === given.generation + 1 && now - record.rotatedAt < REPLAY_GRACE_MS) {
    return { record, opened: opened(record) };
  }
  await sessions().deleteOne({ _id: given.id });
  logger.warn('refresh_token_reused', { audience });
  return null;
}

/** Ends the session of a refresh token, also of one that was replaced since. Null when it was over already. */
export async function endRefreshSession(token: string): Promise<{ id: string } | null> {
  const given = readRefreshToken(token);
  return given && (await sessions().deleteOne({ _id: given.id })).deletedCount > 0 ? { id: given.id } : null;
}

/** Signs out one session at once. Other devices of the same person stay signed in. */
export async function endSession(token: string, expiresAt: number): Promise<void> {
  const sessionId = sessionIdOf(token);
  if (sessionId) await sessions().deleteOne({ _id: sessionId });
  // Sessions opened before devices were listed are remembered as ended instead
  else {
    await EndedSession.collection.updateOne(
      { _id: idOf(token) as never },
      { $set: { expireAt: new Date(expiresAt) } },
      { upsert: true },
    );
  }
}

export async function sessionEnded(token: string): Promise<boolean> {
  const sessionId = sessionIdOf(token);
  if (!sessionId) {
    return Boolean(await EndedSession.collection.findOne({ _id: idOf(token) as never }, { projection: { _id: 1 } }));
  }
  const session = await sessions().findOne({ _id: sessionId });
  if (!session || isOver(session)) return true;
  // Written now and then only, but often enough for the shortest idle limit
  const every = Math.min(60_000, sessionLimits(session.audience ?? 'patient').idleMs / 10);
  if (Date.now() - Date.parse(session.lastSeenAt) > every) {
    await sessions().updateOne({ _id: session._id }, { $set: { lastSeenAt: new Date().toISOString() } });
  }
  return false;
}

/** For a new session that replaces this one on the same device. */
export async function isRemembered(token: string): Promise<boolean> {
  return (await sessions().findOne({ _id: sessionIdOf(token) ?? '' }))?.remember === true;
}

export async function listSessions(userId: string, currentToken: string) {
  const current = sessionIdOf(currentToken);
  const rows = await sessions().find({ userId, expireAt: { $gt: new Date() } }).sort({ lastSeenAt: -1 }).toArray();
  return rows.filter((s) => !isOver(s)).map((s) => ({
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
