import crypto from 'crypto';
import express from 'express';
import { z } from 'zod';
import { deliverOtp, getServerSecurityStatus, otpConsoleLogEnabled } from './config.ts';
import { decryptSensitive, encryptSensitive, isEncryptionConfigured } from './encryption.ts';
import { otpLimit } from './middleware/limits.ts';
import { checkEmailAvailable, CODE_MS, COOLDOWN_MS, emailConfigured, MAX_CODE_ATTEMPTS, sendEmail } from './utils/email.ts';
import { familyCodeEmail, invitationEmail } from './utils/emailTemplates.ts';
import { ConflictError, findRecords, load, phoneLookup, RECORDS } from './repositories/records.ts';
import { answerTime, keepsSavedAnswer, snoozeEnd } from './services/answers.ts';
import { addAuditLog } from './services/audit.ts';
import { accountOf } from './services/accounts.ts';
import { hashPassword, sessionIdOf, signatureMatches, signBody, verifyPassword } from './services/auth.ts';
import type { Access } from './services/refresh.ts';
import { accessExpiry, deviceOf, endSession, openSession, sessionEnded, type SessionRecord } from './services/sessions.ts';
import { clearSessionCookie, startSession } from './utils/sessionCookies.ts';
import type {
  FamilyConsent,
  FamilyDevice,
  FamilyDoseLog,
  FamilyDoseStatus,
  FamilyMedicine,
  FamilyMember,
  FamilyNotificationDelivery,
  FamilyOtpChallenge,
  FamilyRole,
  Language,
} from './types.ts';
import { route } from './utils/http.ts';
import { makeId } from './utils/ids.ts';
import { errorFields, logger } from './utils/logger.ts';
import { dayBefore, daysAgo, lastDates } from './utils/time.ts';
import { day, dayOrEmpty, pastMoment, timeOfDay, timezone } from './validators/common.ts';

// ---------- Phone Normalization & Masking ----------
export function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.length === 10) return `+91${cleaned}`;
  if (cleaned.length === 12 && cleaned.startsWith('91')) return `+${cleaned}`;
  return `+${cleaned}`;
}

export function hashPhone(normalized: string): string {
  return crypto.createHash('sha256').update(`svayu-phone:${normalized}`).digest('hex');
}

export function maskPhone(normalized: string): string {
  const digits = normalized.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  const last3 = digits.slice(-3);
  const prefix = normalized.startsWith('+91') ? '+91' : normalized.slice(0, 3);
  return `${prefix} ••••• ••${last3}`;
}

export function maskEmail(address: string): string {
  const [name, domain] = address.split('@');
  return `${name.slice(0, name.length > 2 ? 2 : 1)}•••@${domain}`;
}

/** An email address, or a phone number for families that joined by phone. Exactly one of them. */
const contactFields = {
  email: z.string().trim().toLowerCase().email().max(180).optional(),
  phone: z.string().min(8).max(20).optional(),
};
const oneContact = (c: { email?: string; phone?: string }) => Boolean(c.email) !== Boolean(c.phone);

interface Contact {
  type: 'email' | 'phone';
  value: string;
  hash: string;
  masked: string;
}

function contactOf({ email, phone }: { email?: string; phone?: string }): Contact {
  if (email) {
    const hash = crypto.createHash('sha256').update(`svayu-email:${email}`).digest('hex');
    return { type: 'email', value: email, hash, masked: maskEmail(email) };
  }
  const value = normalizePhone(phone ?? '');
  return { type: 'phone', value, hash: hashPhone(value), masked: maskPhone(value) };
}

// ---------- Family Session Tokens (HMAC-SHA256) ----------
interface FamilyTokenClaims {
  scope: 'family';
  userId: string;
  familyGroupId: string;
  role: FamilyRole;
  memberId?: string;
  /** The entry in the list of signed-in devices. Older tokens have none. */
  sessionId?: string;
  exp: number;
}

function signFamilyToken(member: FamilyMember, session: SessionRecord): string {
  const payload: FamilyTokenClaims = {
    scope: 'family',
    userId: session.userId,
    familyGroupId: member.familyGroupId,
    role: member.role,
    memberId: member.id,
    sessionId: session._id,
    exp: accessExpiry(session),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `fam.${body}.${signBody(body)}`;
}

/** Null once the person was removed from the family. */
export async function familyAccess(session: SessionRecord): Promise<Access | null> {
  const [member] = await findRecords('familyMembers', { _id: session.memberId ?? '' });
  if (!member || member.status === 'revoked') return null;
  return { token: signFamilyToken(member, session), user: { id: member.id, name: member.name, role: member.role } };
}

function verifyFamilyToken(token: string, evenExpired = false): FamilyTokenClaims | null {
  if (!token.startsWith('fam.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  if (!signatureMatches(body, sig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as FamilyTokenClaims;
    if (parsed.scope !== 'family' || !parsed.exp) return null;
    if (parsed.exp < Date.now() && !(evenExpired && parsed.sessionId)) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface ResolvedActor {
  /** The session token this person signed in with. */
  token: string;
  userId: string;
  familyGroupId: string;
  role: FamilyRole;
  memberId?: string;
  name: string;
  /** Set for invited people only; the owner is not a member of their own group. */
  memberStatus?: FamilyMember['status'];
}

declare global {
  namespace Express {
    interface Request {
      familyActor?: ResolvedActor;
    }
  }
}

/** The person making this request. The router's first step refuses anyone it cannot identify. */
function actorOf(req: express.Request): ResolvedActor {
  if (!req.familyActor) throw new Error('Family route reached without a signed-in person');
  return req.familyActor;
}

// Accounts and memberships are read again on every call, so a revoked member's
// token stops working at once instead of lasting until it expires.
function resolveFamilyActor(req: express.Request): Promise<ResolvedActor | null> {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return actorOfToken(header.slice(7).trim());
  // EventSource cannot send headers, so the live stream opens with a ticket in its address instead
  return actorOfToken(req.path === '/stream' ? useStreamTicket(String(req.query.ticket ?? '')) : '');
}

// ---------- Tickets for the live stream ----------
// An address can end up in a proxy's log, so it carries a ticket that works once, within a minute,
// and never the session token itself.
const TICKET_MS = 60_000;
const streamTickets = new Map<string, { token: string; expiresAt: number }>();

function createStreamTicket(token: string): string {
  for (const [key, { expiresAt }] of streamTickets) if (expiresAt < Date.now()) streamTickets.delete(key);
  const ticket = crypto.randomBytes(32).toString('base64url');
  streamTickets.set(ticket, { token, expiresAt: Date.now() + TICKET_MS });
  return ticket;
}

function useStreamTicket(ticket: string): string {
  const found = streamTickets.get(ticket);
  streamTickets.delete(ticket);
  return found && found.expiresAt > Date.now() ? found.token : '';
}

/** `evenExpired` is for a live stream, which stays open for as long as the session itself is valid. */
async function actorOfToken(rawToken: string, evenExpired = false): Promise<ResolvedActor | null> {
  if (!rawToken) return null;

  const famClaims = verifyFamilyToken(rawToken, evenExpired);
  if (famClaims) {
    const [[member], ended] = await Promise.all([
      findRecords('familyMembers', { _id: famClaims.memberId ?? '', familyGroupId: famClaims.familyGroupId }),
      sessionEnded(rawToken),
    ]);
    if (!member || ended || member.status === 'revoked') return null;
    return {
      token: rawToken,
      userId: famClaims.userId,
      familyGroupId: member.familyGroupId,
      role: member.role,
      memberId: member.id,
      name: member.name,
      memberStatus: member.status,
    };
  }

  const user = await accountOf(rawToken, { evenExpired });
  if (user?.role !== 'user') return null;
  return { token: rawToken, userId: user.id, familyGroupId: user.id, role: 'owner', name: user.name };
}

/** Everyone still invited or connected with this phone number or email address, newest first. */
function findMembersByPhone(phoneHash: string): Promise<FamilyMember[]> {
  return findRecords('familyMembers', { phoneLookup: phoneLookup(phoneHash), status: { $ne: 'revoked' } });
}

// ---------- Limits for codes and invitations, by SMS or email ----------
// Kept in this server's memory, like the limits in middleware/limits.ts
const HOUR_MS = 60 * 60_000;
const smsTimes = new Map<string, number[]>();

function allowSms(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  for (const [k, times] of smsTimes) if (times[times.length - 1] < now - 24 * HOUR_MS) smsTimes.delete(k);
  const recent = (smsTimes.get(key) || []).filter((t) => t >= now - windowMs);
  if (recent.length >= max) return false;
  smsTimes.set(key, [...recent, now]);
  return true;
}
/** Five messages an hour to one number or address, invitations included. */
const allowSmsToPhone = (phoneHash: string) => allowSms(`phone:${phoneHash}`, 5, HOUR_MS);
/** One code a minute. Counted for unknown addresses too, so the answer shows nothing about members. */
const allowCodeNow = (phoneHash: string) => allowSms(`code:${phoneHash}`, 1, COOLDOWN_MS);
/** Twenty invitations a day by one family owner. */
const allowInvitation = (ownerId: string) => allowSms(`owner:${ownerId}`, 20, 24 * HOUR_MS);

// ---------- Optional SMS Webhook (strictly from server env) ----------
function isSmsConfigured(): boolean {
  return getServerSecurityStatus().smsConfigured;
}

// ---------- Helpers ----------
function todayInTz(tz = 'Asia/Kolkata'): { date: string; minutes: number } {
  try {
    const now = new Date();
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hh = Number(parts.find((p) => p.type === 'hour')?.value || '0');
    const mm = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    return { date, minutes: hh * 60 + mm };
  } catch {
    const now = new Date();
    return {
      date: now.toISOString().slice(0, 10),
      minutes: now.getHours() * 60 + now.getMinutes(),
    };
  }
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '08:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 0);
}

function isOnlineDevice(lastSeenAt: string): boolean {
  const ms = new Date(lastSeenAt).getTime();
  return Number.isFinite(ms) && Date.now() - ms < 1000 * 60 * 5;
}

function canOwnerManageMember(member: FamilyMember): boolean {
  return member.status !== 'revoked' && member.status !== 'declined' && member.consent.shareScheduleWithOwner;
}

/** Caregivers see a member only once that person has joined and shares something with caregivers. */
function sharesWithCaregivers(member: FamilyMember): boolean {
  const { shareAdherenceReports, missedDoseAlertsToCaregivers } = member.consent;
  return member.status === 'active' && (shareAdherenceReports || missedDoseAlertsToCaregivers);
}

const NO_CONSENT = { shareScheduleWithOwner: false, shareAdherenceReports: false, missedDoseAlertsToCaregivers: false };

const auditRole = (actor: ResolvedActor) => (actor.role === 'owner' ? 'patient' : actor.role);

function addConsentLog(store: Parameters<typeof addAuditLog>[0], { role, name, id, consent: c }: FamilyMember) {
  const detail = `schedule=${c.shareScheduleWithOwner}, reports=${c.shareAdherenceReports}, missedAlerts=${c.missedDoseAlertsToCaregivers}`;
  addAuditLog(store, role, name, 'FAMILY_CONSENT_UPDATED', id, detail, { actorId: id });
}

// ---------- Real-Time SSE Delivery Hub ----------
interface SseClient {
  id: string;
  res: express.Response;
  actor: ResolvedActor;
}

const sseClients = new Map<string, SseClient>();
/** Enough for every tab and device. Beyond it, the oldest stream makes room. */
const MAX_STREAMS_PER_PERSON = 10;

function broadcastFamilyEvent(
  familyGroupId: string,
  eventType: string,
  payload: Record<string, unknown>,
  targetMemberIds?: string[],
  includeOwner = false,
  includeCaregivers = false
) {
  const message = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients.values()) {
    if (client.actor.familyGroupId !== familyGroupId) continue;
    const isTargetMember =
      client.actor.memberId && targetMemberIds && targetMemberIds.includes(client.actor.memberId);
    const isOwner = client.actor.role === 'owner' && includeOwner;
    const isCaregiver = client.actor.role === 'caregiver' && includeCaregivers;
    if (isTargetMember || isOwner || isCaregiver || (!targetMemberIds && !includeOwner && !includeCaregivers)) {
      try {
        client.res.write(message);
      } catch {
        sseClients.delete(client.id);
      }
    }
  }
}

// ---------- Automated Cross-Device Reminder & Missed-Dose Dispatcher ----------
/** Sends due reminders and records missed doses for every family with an active medicine. */
export async function runFamilyReminderTick(): Promise<void> {
  const groupIds: string[] = await RECORDS.familyMedicines.model.collection.distinct('familyGroupId', DUE_MEDICINES);
  for (let i = 0; i < groupIds.length; i += GROUPS_AT_ONCE) {
    await Promise.all(
      groupIds.slice(i, i + GROUPS_AT_ONCE).map((id) =>
        runGroupTick(id).catch((err) => logger.error('family_reminder_failed', errorFields(err)))
      )
    );
  }
}

async function runGroupTick(familyGroupId: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await sendDueReminders(familyGroupId);
    } catch (err) {
      // A dose was answered at the same moment: look again with fresh data
      if (!(err instanceof ConflictError) || attempt === 3) throw err;
    }
  }
}

const GROUPS_AT_ONCE = 10;
const DUE_MEDICINES = { enabled: true, paused: { $ne: true }, discontinued: { $ne: true } };

async function sendDueReminders(familyGroupId: string): Promise<void> {
  const recent = { familyGroupId, date: { $gte: daysAgo(1) } };
  const [store, members] = await Promise.all([
    load({
      familyMedicines: { where: { familyGroupId, ...DUE_MEDICINES } },
      familyDoseLogs: { where: recent },
      familyDeliveries: { where: recent },
    }),
    findRecords('familyMembers', { familyGroupId, status: 'active' }),
  ]);
  if (store.familyMedicines.length === 0 || members.length === 0) return;
  const devices = await findRecords('familyDevices', { memberId: { $in: members.map((m) => m.id) } });
  // Sent only once the reminder is saved, so that a repeat after a conflict is not sent twice
  const events: Array<Parameters<typeof broadcastFamilyEvent>> = [];
  const nowMs = Date.now();

  for (const med of store.familyMedicines) {
    const member = members.find((m) => m.id === med.memberId);
    if (!member) continue;

    // A late-evening dose still counts after midnight, so yesterday's doses are looked at too
    const today = todayInTz(member.timezone || 'Asia/Kolkata');
    const yesterday = { date: dayBefore(today.date), minutes: today.minutes + 24 * 60 };
    const doses = [today, yesterday].flatMap(({ date, minutes }) =>
      med.reminderTimes.map((scheduledTime) => ({ date, scheduledTime, diff: minutes - hhmmToMinutes(scheduledTime) }))
    );

    for (const { date, scheduledTime, diff } of doses) {
      if (med.startDate && date < med.startDate) continue;
      if (med.endDate && date > med.endDate) continue;
      // Yesterday's dose of a medicine that was only added after it
      if (date === yesterday.date && Date.parse(med.createdAt) > nowMs - diff * 60_000) continue;

      const existingLog = store.familyDoseLogs.find(
        (l) =>
          l.memberId === member.id &&
          l.medicineId === med.id &&
          l.date === date &&
          l.scheduledTime === scheduledTime
      );

      if (existingLog && (existingLog.status === 'taken' || existingLog.status === 'skipped')) {
        continue;
      }

      // Check snooze re-fire
      const snoozeExpired =
        existingLog?.status === 'snoozed' &&
        existingLog.snoozedUntil &&
        new Date(existingLog.snoozedUntil).getTime() <= nowMs;
      // After a snooze the person again has the full time to answer, counted from its end
      const waited = snoozeExpired ? (nowMs - Date.parse(existingLog.snoozedUntil!)) / 60_000 : diff;

      // 1. Send reminder to the member's own registered device(s)
      if ((diff >= 0 && diff <= 15 && !existingLog) || (snoozeExpired && waited < 30)) {
        const dedupeKey = snoozeExpired
          ? `dose:${member.id}:${med.id}:${date}:${scheduledTime}:snooze:${existingLog?.snoozedUntil}`
          : `dose:${member.id}:${med.id}:${date}:${scheduledTime}`;
        if (!store.familyDeliveries.some((d) => d.dedupeKey === dedupeKey)) {
          const onlineDevices = devices.filter(
            (d) => d.memberId === member.id && d.notificationsEnabled && isOnlineDevice(d.lastSeenAt)
          );
          const delivery: FamilyNotificationDelivery = {
            id: makeId('fdel'),
            dedupeKey,
            familyGroupId: member.familyGroupId,
            memberId: member.id,
            targetRole: member.role,
            recipientLabel: `${member.name} (${member.phoneMasked})`,
            medicineId: med.id,
            medicineName: med.name,
            prescribedDose: med.prescribedDose,
            scheduledTime,
            date,
            kind: 'dose_reminder',
            channel: 'device_stream',
            status: onlineDevices.length > 0 ? 'delivered' : 'queued',
            deviceId: onlineDevices[0]?.id,
            createdAt: new Date().toISOString(),
            deliveredAt: onlineDevices.length > 0 ? new Date().toISOString() : undefined,
          };
          store.familyDeliveries.unshift(delivery);

          events.push([
            member.familyGroupId,
            'reminder',
            {
              id: delivery.id,
              kind: 'dose_reminder',
              memberId: member.id,
              memberName: member.name,
              medicineId: med.id,
              medicineName: med.name,
              strength: med.strength,
              prescribedDose: med.prescribedDose,
              foodTiming: med.foodTiming,
              scheduledTime,
              date,
            },
            [member.id],
            false, // do NOT rely on or blast owner's phone for member's routine dose!
            false
          ]);
        }
      }

      // 2. Mark missed after 30 minutes & send caregiver alert ONLY with consent
      if (waited >= 30 && waited <= 240 && (!existingLog || existingLog.status === 'pending' || snoozeExpired)) {
        if (!existingLog) {
          const missedLog: FamilyDoseLog = {
            id: makeId('flog'),
            familyGroupId: member.familyGroupId,
            memberId: member.id,
            medicineId: med.id,
            medicineName: med.name,
            prescribedDose: med.prescribedDose,
            scheduledTime,
            date,
            status: 'missed',
            loggedAt: new Date().toISOString(),
          };
          store.familyDoseLogs.unshift(missedLog);
        } else if (existingLog.status !== 'missed') {
          existingLog.status = 'missed';
          existingLog.loggedAt = new Date().toISOString();
        }

        const missedKey = `missed:${member.id}:${med.id}:${date}:${scheduledTime}`;
        if (!store.familyDeliveries.some((d) => d.dedupeKey === missedKey)) {
          const hasConsent = Boolean(member.consent.missedDoseAlertsToCaregivers);
          const delivery: FamilyNotificationDelivery = {
            id: makeId('fdel'),
            dedupeKey: missedKey,
            familyGroupId: member.familyGroupId,
            memberId: member.id,
            targetRole: 'caregiver',
            recipientLabel: hasConsent ? 'Authorized Caregivers & Owner' : 'Blocked (No Consent)',
            medicineId: med.id,
            medicineName: med.name,
            prescribedDose: med.prescribedDose,
            scheduledTime,
            date,
            kind: 'caregiver_missed_alert',
            channel: 'device_stream',
            status: hasConsent ? 'delivered' : 'blocked_no_consent',
            createdAt: new Date().toISOString(),
            deliveredAt: hasConsent ? new Date().toISOString() : undefined,
          };
          store.familyDeliveries.unshift(delivery);

          if (hasConsent) {
            const caregiverIds = members.filter((m) => m.role === 'caregiver').map((m) => m.id);
            events.push([
              member.familyGroupId,
              'missed_alert',
              {
                id: delivery.id,
                kind: 'caregiver_missed_alert',
                memberId: member.id,
                memberName: member.name,
                medicineId: med.id,
                medicineName: med.name,
                prescribedDose: med.prescribedDose,
                scheduledTime,
                date,
              },
              caregiverIds,
              true, // consented owner receives alert
              true
            ]);
          }
        }
      }
    }
  }

  await store.save();
  for (const event of events) broadcastFamilyEvent(...event);
}

function closeStreams(matches: (actor: ResolvedActor) => boolean) {
  for (const client of sseClients.values()) {
    if (matches(client.actor)) {
      sseClients.delete(client.id);
      client.res.end();
    }
  }
}
const closeMemberStreams = (memberId: string) => closeStreams((actor) => actor.memberId === memberId);
/** For signing out. */
export const closeStreamsOfSession = (sessionId: string) => closeStreams((actor) => sessionIdOf(actor.token) === sessionId);
/** All live streams of an account, or only those of one device. */
export const closeStreamsOfUser = (userId: string, sessionId?: string) =>
  closeStreams((actor) => actor.userId === userId && (!sessionId || sessionIdOf(actor.token) === sessionId));

/** Shows that this person's device is connected. */
async function refreshLastSeen({ memberId }: ResolvedActor): Promise<void> {
  if (!memberId) return;
  const store = await load({ familyDevices: { where: { memberId } } });
  const [device] = store.familyDevices;
  if (!device) return;
  device.lastSeenAt = new Date().toISOString();
  await store.save();
}

let dispatcherStarted = false;
export function startFamilyDispatcher() {
  if (dispatcherStarted) return;
  dispatcherStarted = true;
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runFamilyReminderTick();
    } catch (err) {
      logger.error('family_dispatcher_failed', errorFields(err));
    } finally {
      running = false;
    }
  }, 30_000).unref();
}

/** Ends every live stream, so that the server can shut down. The app reconnects by itself. */
export function closeAllFamilyStreams() {
  for (const client of sseClients.values()) client.res.end();
  sseClients.clear();
}

// ---------- Express Router ----------
export function createFamilyRouter() {
  const router = express.Router();

  // Everything except the two OTP sign-in steps needs a session. Members who have not
  // accepted (or have declined) can only answer the invitation or remove themselves.
  router.use((req, res, next) => {
    if (req.method === 'POST' && /^\/otp\/(send|verify)\/?$/i.test(req.path)) return next();
    return route(async () => {
      const actor = await resolveFamilyActor(req);
      if (!actor) return res.status(401).json({ error: 'Please sign in to view family care.' });
      if (
        actor.memberId &&
        actor.memberStatus !== 'active' &&
        !/^\/(members\/[^/]+\/(respond|revoke)|logout)\/?$/i.test(req.path)
      ) {
        return res.status(403).json({ error: 'Accept the family invitation first.' });
      }
      req.familyActor = actor;
      next();
    })(req, res, next);
  });

  router.post('/logout', route(async (req, res) => {
    const { token } = actorOf(req);
    const sessionId = sessionIdOf(token);
    await endSession(token, verifyFamilyToken(token)?.exp ?? Date.now());
    closeStreams((actor) => actor.token === token || (sessionId !== undefined && sessionIdOf(actor.token) === sessionId));
    clearSessionCookie(res, 'family');
    res.json({ ok: true });
  }));

  router.post('/stream-ticket', route(async (req, res) => {
    res.json({ ticket: createStreamTicket(actorOf(req).token) });
  }));

  // Real-time SSE stream for cross-device notification delivery
  router.get('/stream', route(async (req, res) => {
    const actor = actorOf(req);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    // A Map keeps its order, so the first of this person's streams is the oldest
    const mine = [...sseClients.values()].filter((client) => client.actor.userId === actor.userId);
    for (const old of mine.slice(0, Math.max(0, mine.length - MAX_STREAMS_PER_PERSON + 1))) {
      sseClients.delete(old.id);
      old.res.end();
    }
    const clientId = makeId('sse');
    sseClients.set(clientId, { id: clientId, res, actor });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, role: actor.role, memberId: actor.memberId })}\n\n`);

    let pings = 0;
    const ping = setInterval(async () => {
      try {
        const current = await actorOfToken(actor.token, true);
        if (!current || (current.memberId && current.memberStatus !== 'active')) {
          res.end();
          return;
        }
        res.write(': ping\n\n');
        pings += 1;
        // Every 100 seconds, well inside the 5 minutes after which a device counts as offline
        if (pings % 4 === 0) await refreshLastSeen(actor).catch(() => {});
      } catch {
        clearInterval(ping);
        sseClients.delete(clientId);
      }
    }, 25_000);

    // Before anything is awaited, so that someone who leaves at once is not kept as connected
    res.on('close', () => {
      clearInterval(ping);
      sseClients.delete(clientId);
    });

    // Two tabs opening together can clash here, which must not end the stream
    await refreshLastSeen(actor).catch(() => {});
  }));

  // Main family overview payload (strictly RBAC & consent filtered)
  router.get('/overview', route(async (req, res) => {
    const actor = actorOf(req);

    // Bring this family's reminders and missed doses up to date first
    await runGroupTick(actor.familyGroupId);

    const { familyGroupId } = actor;
    const familyMembers = await findRecords('familyMembers', { familyGroupId });
    const [familyDevices, familyMedicines, familyDoseLogs, familyDeliveries] = await Promise.all([
      findRecords('familyDevices', { memberId: { $in: familyMembers.map((m) => m.id) } }),
      findRecords('familyMedicines', { familyGroupId }),
      findRecords('familyDoseLogs', { familyGroupId }, 1000),
      findRecords('familyDeliveries', { familyGroupId }, 500),
    ]);
    const store = { familyMembers, familyDevices, familyMedicines, familyDoseLogs, familyDeliveries };
    const groupMembers = store.familyMembers.filter((m) => m.familyGroupId === actor.familyGroupId);
    // Each person's day follows their own time zone
    const dayOf = (memberId?: string) => todayInTz(groupMembers.find((m) => m.id === memberId)?.timezone);
    const { date: today } = dayOf(actor.memberId);

    // Filter visible members based on role
    const visibleMembers = groupMembers.filter(
      (m) => actor.role === 'owner' || m.id === actor.memberId || (actor.role === 'caregiver' && sharesWithCaregivers(m))
    );

    const membersPublic = visibleMembers.map((m) => {
      const own = actor.role === 'owner' || m.id === actor.memberId;
      const devices = store.familyDevices
        .filter((d) => own && d.memberId === m.id)
        .map((d) => ({
          id: d.id,
          label: d.label,
          platform: d.platform,
          notificationsEnabled: d.notificationsEnabled,
          lastSeenAt: d.lastSeenAt,
          online: isOnlineDevice(d.lastSeenAt),
        }));
      return {
        id: m.id,
        name: m.name,
        relationship: m.relationship,
        contactType: m.contactType ?? 'phone',
        phoneMasked: own ? m.phoneMasked : '',
        role: m.role,
        status: m.status,
        // Show invite code only to Owner for pending invites, never expose to revoked/others
        inviteCode:
          actor.role === 'owner' && (m.status === 'invited' || m.status === 'otp_verified')
            ? m.inviteCode
            : '',
        consent: m.consent,
        language: m.language,
        timezone: m.timezone,
        createdAt: m.createdAt,
        acceptedAt: m.acceptedAt,
        revokedAt: m.revokedAt,
        devices,
        hasConsentToManage: actor.role === 'owner' ? canOwnerManageMember(m) : m.id === actor.memberId,
      };
    });

    // Determine which member IDs the actor can read medicines/schedules for
    const readableMemberIds = new Set(
      visibleMembers
        .filter((m) => {
          if (actor.role === 'family_member') return m.id === actor.memberId;
          if (m.status === 'revoked' || m.status === 'declined') return false;
          if (actor.role === 'owner') return m.consent.shareScheduleWithOwner || m.consent.shareAdherenceReports;
          if (actor.role === 'caregiver') return m.status === 'active' && m.consent.shareAdherenceReports;
          return false;
        })
        .map((m) => m.id)
    );

    const visibleMedicines = store.familyMedicines
      .filter((med) => med.familyGroupId === actor.familyGroupId && readableMemberIds.has(med.memberId))
      .map((med) => ({
        id: med.id,
        memberId: med.memberId,
        name: med.name,
        strength: med.strength,
        medicineType: med.medicineType,
        prescribedDose: med.prescribedDose,
        frequencyPreset: med.frequencyPreset,
        reminderTimes: med.reminderTimes,
        foodTiming: med.foodTiming,
        startDate: med.startDate,
        endDate: med.endDate,
        prescribingDoctor: med.prescribingDoctor,
        instructions: decryptSensitive(med.instructionsEncrypted),
        enabled: med.enabled,
        paused: med.paused,
        discontinued: med.discontinued,
        updatedAt: med.updatedAt,
      }));

    // Logs (visible if member owns them OR member consented to shareAdherenceReports)
    const adherenceReadableIds = new Set(
      visibleMembers
        .filter((m) =>
          actor.role === 'family_member'
            ? m.id === actor.memberId
            : readableMemberIds.has(m.id) && m.consent.shareAdherenceReports
        )
        .map((m) => m.id)
    );

    const visibleLogs = store.familyDoseLogs
      .filter((l) => l.familyGroupId === actor.familyGroupId && adherenceReadableIds.has(l.memberId))
      .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime())
      .slice(0, 200)
      .map((l) => ({
        id: l.id,
        memberId: l.memberId,
        medicineId: l.medicineId,
        medicineName: l.medicineName,
        prescribedDose: l.prescribedDose,
        scheduledTime: l.scheduledTime,
        date: l.date,
        status: l.status,
        snoozeMinutes: l.snoozeMinutes,
        snoozedUntil: l.snoozedUntil,
        note: l.noteEncrypted ? decryptSensitive(l.noteEncrypted) : '',
        loggedAt: l.loggedAt,
      }));

    // Build today's schedule across readable active/invited members
    const todaySchedule: Array<{
      key: string;
      date: string;
      memberId: string;
      memberName: string;
      relationship: string;
      medicineId: string;
      medicineName: string;
      strength: string;
      prescribedDose: string;
      medicineType: FamilyMedicine['medicineType'];
      foodTiming: FamilyMedicine['foodTiming'];
      instructions: string;
      scheduledTime: string;
      status: FamilyDoseStatus;
      snoozedUntil?: string;
      loggedAt?: string;
    }> = [];

    for (const med of visibleMedicines) {
      if (!med.enabled || med.paused || med.discontinued) continue;
      const { date, minutes: nowMins } = dayOf(med.memberId);
      if (med.startDate && date < med.startDate) continue;
      if (med.endDate && date > med.endDate) continue;
      const member = visibleMembers.find((m) => m.id === med.memberId);
      if (!member) continue;
      for (const hhmm of med.reminderTimes) {
        const log = visibleLogs.find(
          (l) =>
            l.memberId === med.memberId &&
            l.medicineId === med.id &&
            l.date === date &&
            l.scheduledTime === hhmm
        );
        let status: FamilyDoseStatus = log?.status || 'pending';
        // Without consent to see answers, a dose must not be reported as missed
        if (!log && adherenceReadableIds.has(med.memberId) && nowMins - hhmmToMinutes(hhmm) > 30) {
          status = 'missed';
        }
        todaySchedule.push({
          key: `${med.memberId}:${med.id}:${date}:${hhmm}`,
          date,
          memberId: med.memberId,
          memberName: member.name,
          relationship: member.relationship,
          medicineId: med.id,
          medicineName: med.name,
          strength: med.strength,
          prescribedDose: med.prescribedDose,
          medicineType: med.medicineType,
          foodTiming: med.foodTiming,
          instructions: med.instructions,
          scheduledTime: hhmm,
          status,
          snoozedUntil: log?.snoozedUntil,
          loggedAt: log?.loggedAt,
        });
      }
    }
    todaySchedule.sort((a, b) => hhmmToMinutes(a.scheduledTime) - hhmmToMinutes(b.scheduledTime));

    const taken = todaySchedule.filter((s) => s.status === 'taken').length;
    const missed = todaySchedule.filter((s) => s.status === 'missed').length;
    const skipped = todaySchedule.filter((s) => s.status === 'skipped').length;
    const snoozed = todaySchedule.filter((s) => s.status === 'snoozed').length;
    const pending = todaySchedule.filter((s) => s.status === 'pending').length;
    const total = todaySchedule.length;
    const adherencePercent = total > 0 ? Math.round((taken / total) * 100) : 0;

    // Notification deliveries
    const visibleDeliveries = store.familyDeliveries
      .filter((d) => {
        if (d.familyGroupId !== actor.familyGroupId) return false;
        if (actor.role === 'family_member') return d.memberId === actor.memberId;
        if (actor.role === 'caregiver') {
          const member = groupMembers.find((m) => m.id === d.memberId);
          return Boolean(member?.status === 'active' && member.consent.missedDoseAlertsToCaregivers && d.kind === 'caregiver_missed_alert');
        }
        // Owner: medicine names and missed doses are shown only while the member shares them
        if (d.kind === 'invitation') return true;
        if (!readableMemberIds.has(d.memberId)) return false;
        if (d.kind === 'caregiver_missed_alert') {
          return Boolean(groupMembers.find((m) => m.id === d.memberId)?.consent.missedDoseAlertsToCaregivers);
        }
        return true;
      })
      .slice(0, 120)
      .map((d) => ({
        id: d.id,
        memberId: d.memberId,
        targetRole: d.targetRole,
        recipientLabel: d.recipientLabel,
        medicineName: d.medicineName,
        prescribedDose: d.prescribedDose,
        scheduledTime: d.scheduledTime,
        date: d.date,
        kind: d.kind,
        channel: d.channel,
        status: d.status,
        createdAt: d.createdAt,
        deliveredAt: d.deliveredAt,
        acknowledgedAt: d.acknowledgedAt,
      }));

    // Active actionable alerts for the current session
    const alerts = visibleDeliveries
      .filter((d) => {
        if (actor.role === 'family_member') {
          return d.kind === 'dose_reminder' && d.date === dayOf(d.memberId).date && (d.status === 'delivered' || d.status === 'queued');
        }
        return d.kind === 'caregiver_missed_alert' && d.date === dayOf(d.memberId).date && d.status === 'delivered';
      })
      .slice(0, 10)
      .map((d) => ({
        id: d.id,
        kind: d.kind as 'dose_reminder' | 'caregiver_missed_alert',
        memberId: d.memberId,
        memberName: groupMembers.find((m) => m.id === d.memberId)?.name || 'Family Member',
        medicineId: store.familyDeliveries.find((x) => x.id === d.id)?.medicineId || '',
        medicineName: d.medicineName,
        prescribedDose: d.prescribedDose,
        scheduledTime: d.scheduledTime,
        date: d.date,
        createdAt: d.createdAt,
      }));

    res.json({
      session: {
        role: actor.role,
        userId: actor.userId,
        name: actor.name,
        memberId: actor.memberId,
      },
      encryptionEnabled: isEncryptionConfigured(),
      smsConfigured: isSmsConfigured(),
      emailConfigured: emailConfigured(),
      today,
      members: membersPublic,
      todaySchedule,
      medicines: visibleMedicines,
      doseLogs: visibleLogs,
      deliveries: visibleDeliveries,
      alerts,
      summary: { taken, pending, missed, skipped, snoozed, total, adherencePercent },
    });
  }));

  // 1. Add Family Member & Generate OTP Invitation
  const inviteSchema = z.object({
    name: z.string().min(2).max(100),
    relationship: z.string().min(2).max(60),
    ...contactFields,
    role: z.enum(['family_member', 'caregiver']).default('family_member'),
    language: z.enum(['en', 'gu', 'hi']).default('en'),
    timezone: timezone.default('Asia/Kolkata'),
  }).refine(oneContact);

  /** The code is not in this email: it would expire before most people read it. They ask for one when they open it. */
  const sendInvitation = (to: string, inviter: string) => {
    const link = `${new URL(process.env.APP_URL?.trim() || 'http://localhost:3000').origin}/#family`;
    return sendEmail(to, invitationEmail(inviter, link), '[Svayu dev family invitation] An email would be sent now.');
  };

  router.post('/members/invite', route(async (req, res) => {
    const actor = actorOf(req);
    if (actor.role !== 'owner') {
      return res.status(403).json({ error: 'Only the family owner can invite new members.' });
    }

    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid name, relationship, and email address.' });
    }
    const contact = contactOf(parsed.data);
    if (contact.type === 'email') await checkEmailAvailable('Email is not set up on the server, so invitations cannot be sent.');

    const store = await load({ familyMembers: { where: { familyGroupId: actor.familyGroupId } } }, [
      'familyOtpChallenges',
      'familyDeliveries',
      'auditLogs',
    ]);
    if (contact.type === 'phone' && contact.value.replace(/\D/g, '').length < 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
    }
    const pHash = contact.hash;

    if (
      store.familyMembers.some(
        (m) => m.familyGroupId === actor.familyGroupId && m.phoneHash === pHash && m.status !== 'revoked'
      )
    ) {
      const what = contact.type === 'email' ? 'email address' : 'mobile number';
      return res.status(409).json({ error: `This ${what} is already connected or invited in your family.` });
    }
    if (!allowSmsToPhone(pHash) || !allowInvitation(actor.userId)) {
      return res.status(429).json({ error: 'Too many invitations sent. Please try again later.' });
    }

    const now = new Date().toISOString();
    const memberId = makeId('fmem');
    const inviteCode = `SVY-${crypto.randomInt(1000, 9999)}`;
    const member: FamilyMember = {
      id: memberId,
      familyGroupId: actor.familyGroupId,
      ownerUserId: actor.userId,
      name: parsed.data.name.trim(),
      relationship: parsed.data.relationship.trim(),
      contactType: contact.type,
      phoneHash: pHash,
      phoneMasked: contact.masked,
      phoneEncrypted: encryptSensitive(contact.value),
      role: parsed.data.role,
      status: 'invited',
      inviteCode,
      consent: {
        shareScheduleWithOwner: true,
        shareAdherenceReports: true,
        missedDoseAlertsToCaregivers: false, // requires explicit opt-in from member!
        updatedAt: now,
      },
      language: parsed.data.language as Language,
      timezone: parsed.data.timezone,
      createdAt: now,
    };

    // Cryptographically random 6-digit OTP hashed with scrypt + salt
    const otpPlain = String(crypto.randomInt(100000, 1000000));
    store.familyMembers.unshift(member);
    if (contact.type === 'phone') {
      const { hash: codeHash, salt: codeSalt } = await hashPassword(otpPlain);
      const challenge: FamilyOtpChallenge = {
        id: makeId('fotp'),
        memberId,
        phoneHash: pHash,
        codeHash,
        codeSalt,
        expiresAt: new Date(Date.now() + CODE_MS).toISOString(),
        attempts: 0,
        maxAttempts: MAX_CODE_ATTEMPTS,
        used: false,
        createdAt: now,
      };
      store.familyOtpChallenges.unshift(challenge);
    }

    const delivery: FamilyNotificationDelivery = {
      id: makeId('fdel'),
      dedupeKey: `invite:${memberId}:${now}`,
      familyGroupId: actor.familyGroupId,
      memberId,
      targetRole: member.role,
      recipientLabel: `${member.name} (${member.phoneMasked})`,
      medicineId: '',
      medicineName: 'Family Invitation',
      prescribedDose: inviteCode,
      scheduledTime: new Date().toTimeString().slice(0, 5),
      date: now.slice(0, 10),
      kind: 'invitation',
      channel: 'local_notification',
      status: 'queued',
      createdAt: now,
    };
    store.familyDeliveries.unshift(delivery);

    addAuditLog(
      store,
      'patient',
      actor.name,
      'FAMILY_INVITE',
      memberId,
      `Invited ${member.name} (${member.role})`
    );
    await store.save();

    // Sent only after the invitation is saved, so that a saved code always matches the one received
    let smsSent = false;
    let smsError: string | undefined;
    let emailSent = false;
    if (contact.type === 'email') {
      emailSent = (await sendInvitation(contact.value, actor.name)) === 'sent';
    } else {
      const smsResult = await deliverOtp(
        contact.value,
        `Svayu Family Care Invite: Code ${inviteCode}, OTP ${otpPlain} (valid ${CODE_MS / 60_000} mins). Accept only if you know the sender.`
      );
      smsSent = smsResult.sent;
      smsError = smsResult.sent ? undefined : smsResult.error;
    }
    if (smsSent || emailSent) {
      Object.assign(delivery, {
        channel: emailSent ? 'email' : 'sms_webhook',
        status: 'delivered',
        deliveredAt: new Date().toISOString(),
      });
      await store.save().catch((err) => logger.error('invite_status_not_saved', errorFields(err)));
    }

    res.status(201).json({
      member: {
        id: member.id,
        name: member.name,
        relationship: member.relationship,
        contactType: contact.type,
        phoneMasked: member.phoneMasked,
        role: member.role,
        status: member.status,
        inviteCode: member.inviteCode,
      },
      smsSent,
      smsError,
      emailSent,
      expiresInMinutes: CODE_MS / 60_000,
    });
  }));

  // Send the invitation email once more, for example after it failed
  router.post('/members/:id/resend-invite', route(async (req, res) => {
    const actor = actorOf(req);
    if (actor.role !== 'owner') return res.status(403).json({ error: 'Only the family owner can send invitations.' });
    const [member] = await findRecords('familyMembers', { _id: req.params.id, familyGroupId: actor.familyGroupId });
    if (!member) return res.status(404).json({ error: 'Family member not found.' });
    if (member.status !== 'invited' || member.contactType !== 'email') {
      return res.status(409).json({ error: 'There is no open email invitation for this person.' });
    }
    await checkEmailAvailable('Email is not set up on the server, so invitations cannot be sent.');
    if (!allowSms(`invite:${member.id}`, 1, COOLDOWN_MS)) {
      return res.status(429).json({ error: 'Please wait a minute before sending it again.' });
    }
    if (!allowSmsToPhone(member.phoneHash) || !allowInvitation(actor.userId)) {
      return res.status(429).json({ error: 'Too many invitations sent. Please try again later.' });
    }
    if ((await sendInvitation(decryptSensitive(member.phoneEncrypted), actor.name)) !== 'sent') {
      return res.status(502).json({ error: 'The invitation could not be sent. Please try again in a few minutes.' });
    }
    res.json({ ok: true });
  }, { retry: false }));

  // Resend OTP for an existing invited/active member (for login on their own phone)
  router.post('/otp/send', otpLimit, route(async (req, res) => {
    const schema = z.object(contactFields).refine(oneContact);
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email address.' });

    const contact = contactOf(parsed.data);
    const byEmail = contact.type === 'email';
    if (byEmail) {
      await checkEmailAvailable('Email is not set up on the server, so codes cannot be sent.');
    } else if (!isSmsConfigured() && !otpConsoleLogEnabled()) {
      return res.status(503).json({ error: 'SMS is not set up on the server, so codes cannot be sent.' });
    }

    const pHash = contact.hash;
    if (!allowCodeNow(pHash)) {
      return res.status(429).json({ error: 'Please wait a minute before asking for another code.', retryAfter: COOLDOWN_MS / 1000 });
    }
    if (!allowSmsToPhone(pHash)) {
      const what = byEmail ? 'address' : 'number';
      return res.status(429).json({ error: `Too many codes requested for this ${what}. Try again in an hour.` });
    }
    // Same answer whether or not the person was invited, so this route reveals nothing about members
    const accepted = {
      ok: true,
      message: byEmail
        ? 'If this email address has been invited, a code is on its way. Check your spam folder too.'
        : 'If this number has been invited, a code is on its way by SMS.',
    };
    const [member] = await findMembersByPhone(pHash);
    if (!member) {
      await hashPassword(pHash); // Takes as long as making a real code, so timing shows nothing either
      return res.json(accepted);
    }
    const store = await load({ familyOtpChallenges: { where: { memberId: member.id, used: false } } });

    // Invalidate older unused OTPs for this member
    for (const c of store.familyOtpChallenges) c.used = true;

    const otpPlain = String(crypto.randomInt(100000, 1000000));
    const { hash: codeHash, salt: codeSalt } = await hashPassword(otpPlain);
    store.familyOtpChallenges.unshift({
      id: makeId('fotp'),
      memberId: member.id,
      phoneHash: pHash,
      codeHash,
      codeSalt,
      expiresAt: new Date(Date.now() + CODE_MS).toISOString(),
      attempts: 0,
      maxAttempts: MAX_CODE_ATTEMPTS,
      used: false,
      createdAt: new Date().toISOString(),
    });

    await store.save();
    res.json(accepted);

    if (byEmail) {
      // The answer has gone out already, because waiting for this would show who is a member. sendEmail logs a failure
      await sendEmail(contact.value, familyCodeEmail(otpPlain, CODE_MS), `[Svayu dev OTP] Svayu OTP: ${otpPlain}`);
      return;
    }
    const smsResult = await deliverOtp(
      contact.value,
      `Svayu OTP: ${otpPlain}. Valid for ${CODE_MS / 60_000} minutes. Do not share with anyone.`
    );
    if (!smsResult.sent) logger.error('otp_sms_failed');
  }));

  // Verify OTP, issue individual family session token (never Owner token!)
  router.post('/otp/verify', otpLimit, route(async (req, res) => {
    const schema = z.object({
      ...contactFields,
      otp: z.string().length(6).regex(/^\d{6}$/),
      deviceLabel: z.string().min(2).max(80).optional(),
      platform: z.enum(['android', 'ios', 'web']).optional(),
      acceptInvitation: z.boolean().optional(),
      consent: z
        .object({
          shareScheduleWithOwner: z.boolean(),
          shareAdherenceReports: z.boolean(),
          missedDoseAlertsToCaregivers: z.boolean(),
        })
        .optional(),
    }).refine(oneContact);
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter your email address and 6-digit code.' });

    // One person can be invited by several families, so the code decides which membership it opens
    const open = await findMembersByPhone(contactOf(parsed.data).hash);
    const tries = await load({
      familyOtpChallenges: { where: { memberId: { $in: open.map((m) => m.id) }, used: false } },
    });
    const matching = await Promise.all(
      tries.familyOtpChallenges.map(
        async (c) =>
          Date.parse(c.expiresAt) > Date.now() &&
          c.attempts < c.maxAttempts &&
          (await verifyPassword(parsed.data.otp, c.codeHash, c.codeSalt)) &&
          c.memberId
      )
    );
    const memberId = matching.find(Boolean) || '';
    if (!memberId && tries.familyOtpChallenges.length > 0) {
      // A wrong code counts against every open invitation, so none of them can be guessed without limit
      for (const c of tries.familyOtpChallenges) {
        c.attempts += 1;
        if (c.attempts >= c.maxAttempts || Date.parse(c.expiresAt) < Date.now()) c.used = true;
      }
      await tries.save();
      return res.status(401).json({ error: 'Incorrect or expired code. Check it, or request a new one.' });
    }
    const store = await load(
      {
        familyMembers: { where: { _id: memberId } },
        familyOtpChallenges: { where: { memberId, used: false } },
        familyDevices: { where: { memberId } },
      },
      ['auditLogs']
    );
    const [member] = store.familyMembers;
    const [challenge] = store.familyOtpChallenges;
    // One message for every failure, so this route does not reveal which numbers are members
    const refuse = () =>
      res.status(401).json({ error: 'Incorrect or expired code. Check it, or request a new one.' });
    if (!member || !challenge) {
      await hashPassword(parsed.data.otp); // Takes as long as checking a real code
      return refuse();
    }
    if (new Date(challenge.expiresAt).getTime() < Date.now() || challenge.attempts >= challenge.maxAttempts) {
      challenge.used = true;
      await store.save();
      return refuse();
    }

    challenge.attempts += 1;
    if (!(await verifyPassword(parsed.data.otp, challenge.codeHash, challenge.codeSalt))) {
      await store.save();
      return refuse();
    }

    challenge.used = true;
    const now = new Date().toISOString();
    // Only an answer to the invitation sets the sharing switches. Signing in again leaves them alone.
    const answering = member.status === 'invited' || member.status === 'otp_verified';
    const linkedUserId = member.linkedUserId || `fusr-${member.id}`;
    member.linkedUserId = linkedUserId;

    if (parsed.data.acceptInvitation !== false && (member.status === 'invited' || member.status === 'otp_verified')) {
      member.status = 'active';
      member.acceptedAt = now;
    } else if (member.status === 'invited') {
      member.status = 'otp_verified';
    }

    if (answering && member.status === 'active') member.consent = { ...(parsed.data.consent ?? NO_CONSENT), updatedAt: now };

    // Register this phone automatically
    const deviceLabel = parsed.data.deviceLabel || `${member.name}'s Phone`;
    const existingDevice = store.familyDevices.find(
      (d) => d.memberId === member.id && d.label === deviceLabel
    );
    if (existingDevice) {
      existingDevice.lastSeenAt = now;
      existingDevice.notificationsEnabled = true;
    } else {
      store.familyDevices.push({
        id: makeId('fdev'),
        memberId: member.id,
        userId: linkedUserId,
        label: deviceLabel,
        platform: parsed.data.platform || 'android',
        pushTokenMasked: `dev-${crypto.randomBytes(4).toString('hex')}`,
        notificationsEnabled: true,
        lastSeenAt: now,
        createdAt: now,
      });
    }

    addAuditLog(store, member.role, member.name, 'FAMILY_OTP_VERIFIED', member.id, `Verified OTP (${member.status})`, {
      actorId: member.id,
    });
    if (answering) addConsentLog(store, member);
    await store.save();

    const { record, opened } = await openSession({ userId: linkedUserId, audience: 'family', memberId: member.id }, deviceOf(req));
    await startSession(req, res, opened);
    const token = signFamilyToken(member, record);

    res.json({
      token,
      session: {
        role: member.role,
        userId: linkedUserId,
        memberId: member.id,
        name: member.name,
      },
      member: {
        id: member.id,
        name: member.name,
        status: member.status,
        role: member.role,
        consent: member.consent,
      },
    });
  }));

  // Accept or decline invitation
  router.post('/members/:id/respond', route(async (req, res) => {
    const actor = actorOf(req);
    const schema = z.object({
      decision: z.enum(['accept', 'decline']),
      consent: z
        .object({
          shareScheduleWithOwner: z.boolean(),
          shareAdherenceReports: z.boolean(),
          missedDoseAlertsToCaregivers: z.boolean(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid decision.' });

    const store = await load({ familyMembers: { where: { _id: req.params.id, familyGroupId: actor.familyGroupId } } }, ['auditLogs']);
    const member = store.familyMembers.find((m) => m.id === req.params.id && m.familyGroupId === actor.familyGroupId);
    if (!member) return res.status(404).json({ error: 'Family member not found.' });
    if (actor.role !== 'family_member' && actor.role !== 'caregiver') {
      return res.status(403).json({ error: 'Only the invited member can accept or decline using their verified session.' });
    }
    if (actor.memberId !== member.id) {
      return res.status(403).json({ error: 'You can only respond to your own invitation.' });
    }

    const now = new Date().toISOString();
    member.status = parsed.data.decision === 'accept' ? 'active' : 'declined';
    if (parsed.data.decision === 'accept') member.acceptedAt = now;
    const agreed = parsed.data.decision === 'accept' ? parsed.data.consent : undefined;
    if (agreed || actor.memberStatus !== 'active' || parsed.data.decision === 'decline') {
      member.consent = { ...(agreed ?? NO_CONSENT), updatedAt: now };
    }

    addAuditLog(store, member.role, member.name, 'FAMILY_INVITE_RESPONSE', member.id, parsed.data.decision, {
      actorId: member.id,
    });
    addConsentLog(store, member);
    await store.save();
    if (parsed.data.decision === 'decline') closeMemberStreams(member.id);
    res.json({ ok: true, status: member.status, consent: member.consent });
  }));

  // Update Consent Settings (Family Member controls their own consent)
  router.put('/members/:id/consent', route(async (req, res) => {
    const actor = actorOf(req);
    const schema = z.object({
      shareScheduleWithOwner: z.boolean(),
      shareAdherenceReports: z.boolean(),
      missedDoseAlertsToCaregivers: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid consent settings.' });

    const store = await load({ familyMembers: { where: { _id: req.params.id, familyGroupId: actor.familyGroupId } } }, ['auditLogs']);
    const member = store.familyMembers.find((m) => m.id === req.params.id && m.familyGroupId === actor.familyGroupId);
    if (!member) return res.status(404).json({ error: 'Family member not found.' });

    // Consent belongs to the member: the owner must not be able to switch sharing back on
    if (actor.memberId !== member.id) {
      return res.status(403).json({ error: 'Only the family member can change their own consent settings.' });
    }

    const nextConsent: FamilyConsent = {
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    member.consent = nextConsent;
    addConsentLog(store, member);
    await store.save();
    res.json({ ok: true, consent: nextConsent });
  }));

  // Revoke Access Anytime (Owner OR the Family Member themselves)
  router.post('/members/:id/revoke', route(async (req, res) => {
    const actor = actorOf(req);

    const store = await load({ familyMembers: { where: { _id: req.params.id, familyGroupId: actor.familyGroupId } } }, ['auditLogs']);
    const member = store.familyMembers.find((m) => m.id === req.params.id && m.familyGroupId === actor.familyGroupId);
    if (!member) return res.status(404).json({ error: 'Family member not found.' });
    if (actor.role !== 'owner' && actor.memberId !== member.id) {
      return res.status(403).json({ error: 'Not permitted to revoke this member.' });
    }

    const now = new Date().toISOString();
    member.status = 'revoked';
    member.revokedAt = now;
    member.consent = {
      shareScheduleWithOwner: false,
      shareAdherenceReports: false,
      missedDoseAlertsToCaregivers: false,
      updatedAt: now,
    };
    addAuditLog(store, auditRole(actor), actor.name, 'FAMILY_ACCESS_REVOKED', member.id, 'Access & sharing revoked immediately');
    await store.save();
    closeMemberStreams(member.id);
    res.json({ ok: true, status: 'revoked' });
  }));

  // Register individual device (for notifications on member's own phone)
  router.post('/devices/register', route(async (req, res) => {
    const actor = actorOf(req);
    const schema = z.object({
      memberId: z.string().optional(),
      label: z.string().min(2).max(80),
      platform: z.enum(['android', 'ios', 'web']).default('android'),
      notificationsEnabled: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide a valid device label.' });

    const targetMemberId = actor.memberId || parsed.data.memberId;
    if (!targetMemberId) return res.status(400).json({ error: 'Select a family member to register this device.' });
    const store = await load({
      familyMembers: { where: { _id: targetMemberId, familyGroupId: actor.familyGroupId } },
      familyDevices: { where: { memberId: targetMemberId } },
    });
    const member = store.familyMembers.find((m) => m.id === targetMemberId && m.familyGroupId === actor.familyGroupId);
    if (!member) return res.status(404).json({ error: 'Member not found.' });
    if (actor.role !== 'owner' && actor.memberId !== member.id) {
      return res.status(403).json({ error: 'You can only register devices for your own account.' });
    }

    const now = new Date().toISOString();
    let device = store.familyDevices.find((d) => d.memberId === member.id && d.label === parsed.data.label);
    if (device) {
      device.notificationsEnabled = parsed.data.notificationsEnabled;
      device.platform = parsed.data.platform;
      device.lastSeenAt = now;
    } else {
      device = {
        id: makeId('fdev'),
        memberId: member.id,
        userId: actor.userId,
        label: parsed.data.label.trim(),
        platform: parsed.data.platform,
        pushTokenMasked: `dev-${crypto.randomBytes(4).toString('hex')}`,
        notificationsEnabled: parsed.data.notificationsEnabled,
        lastSeenAt: now,
        createdAt: now,
      };
      store.familyDevices.push(device);
    }
    await store.save();
    res.json({ ok: true, device });
  }));

  // 2. Individual Medicine Management (AI can NEVER modify prescribed doses)
  const medSchema = z.object({
    memberId: z.string().min(2),
    name: z.string().min(2).max(120),
    strength: z.string().max(60).default(''),
    medicineType: z
      .enum(['tablet', 'capsule', 'syrup', 'drops', 'injection', 'inhaler', 'powder', 'ointment', 'other'])
      .default('tablet'),
    prescribedDose: z.string().min(1).max(80),
    frequencyPreset: z.enum(['once', 'twice', 'thrice', 'four', 'custom']).default('twice'),
    reminderTimes: z.array(timeOfDay).min(1).max(8),
    foodTiming: z.enum(['before_food', 'after_food', 'with_food']).default('after_food'),
    startDate: day,
    endDate: dayOrEmpty.default(''),
    prescribingDoctor: z.string().max(100).default(''),
    instructions: z.string().max(300).default(''),
  });

  router.post('/medicines', route(async (req, res) => {
    const actor = actorOf(req);
    if (actor.role === 'caregiver') {
      return res.status(403).json({ error: 'Caregivers have view-only access and cannot add medicines.' });
    }
    const parsed = medSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check medicine name, dosage, dates, and HH:mm times.' });

    const store = await load(
      { familyMembers: { where: { _id: parsed.data.memberId, familyGroupId: actor.familyGroupId } } },
      ['familyMedicines', 'auditLogs']
    );
    const member = store.familyMembers.find(
      (m) => m.id === parsed.data.memberId && m.familyGroupId === actor.familyGroupId
    );
    if (!member) return res.status(404).json({ error: 'Family member not found.' });
    if (actor.role === 'owner' && !canOwnerManageMember(member)) {
      return res.status(403).json({ error: 'This family member has revoked schedule management consent.' });
    }
    if (actor.role === 'family_member' && actor.memberId !== member.id) {
      return res.status(403).json({ error: 'You can only manage your own medicines.' });
    }

    const now = new Date().toISOString();
    const med: FamilyMedicine = {
      id: makeId('fmed'),
      familyGroupId: actor.familyGroupId,
      memberId: member.id,
      name: parsed.data.name.trim(),
      strength: parsed.data.strength.trim(),
      medicineType: parsed.data.medicineType,
      prescribedDose: parsed.data.prescribedDose.trim(),
      frequencyPreset: parsed.data.frequencyPreset,
      reminderTimes: Array.from(new Set(parsed.data.reminderTimes)).sort(),
      foodTiming: parsed.data.foodTiming,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      prescribingDoctor: parsed.data.prescribingDoctor.trim(),
      instructionsEncrypted: encryptSensitive(parsed.data.instructions.trim()),
      enabled: true,
      paused: false,
      discontinued: false,
      createdByRole: actor.role,
      createdAt: now,
      updatedAt: now,
    };

    store.familyMedicines.unshift(med);
    addAuditLog(store, auditRole(actor), actor.name, 'FAMILY_MED_ADDED', med.id, 'Added a medicine');
    await store.save();
    res.status(201).json({ id: med.id, medicine: { ...med, instructions: parsed.data.instructions.trim() } });
  }));

  router.put('/medicines/:id', route(async (req, res) => {
    const actor = actorOf(req);
    if (actor.role === 'caregiver') {
      return res.status(403).json({ error: 'Caregivers cannot modify prescribed medicines.' });
    }

    const store = await load(
      {
        familyMedicines: { where: { _id: req.params.id, familyGroupId: actor.familyGroupId } },
        familyMembers: { where: { familyGroupId: actor.familyGroupId } },
      },
      ['auditLogs']
    );
    const med = store.familyMedicines.find((m) => m.id === req.params.id && m.familyGroupId === actor.familyGroupId);
    if (!med) return res.status(404).json({ error: 'Medicine not found.' });
    const member = store.familyMembers.find((m) => m.id === med.memberId);
    if (!member) return res.status(404).json({ error: 'Member not found.' });
    if (actor.role === 'owner' && !canOwnerManageMember(member)) {
      return res.status(403).json({ error: 'Consent revoked for this member.' });
    }
    if (actor.role === 'family_member' && actor.memberId !== member.id) {
      return res.status(403).json({ error: 'You can only edit your own medicines.' });
    }

    const patchSchema = medSchema.partial().extend({
      enabled: z.boolean().optional(),
      paused: z.boolean().optional(),
      discontinued: z.boolean().optional(),
    });
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid medicine update.' });

    if (parsed.data.name !== undefined) med.name = parsed.data.name.trim();
    if (parsed.data.strength !== undefined) med.strength = parsed.data.strength.trim();
    if (parsed.data.medicineType !== undefined) med.medicineType = parsed.data.medicineType;
    if (parsed.data.prescribedDose !== undefined) med.prescribedDose = parsed.data.prescribedDose.trim();
    if (parsed.data.frequencyPreset !== undefined) med.frequencyPreset = parsed.data.frequencyPreset;
    if (parsed.data.reminderTimes !== undefined) {
      med.reminderTimes = Array.from(new Set(parsed.data.reminderTimes)).sort();
    }
    if (parsed.data.foodTiming !== undefined) med.foodTiming = parsed.data.foodTiming;
    if (parsed.data.startDate !== undefined) med.startDate = parsed.data.startDate;
    if (parsed.data.endDate !== undefined) med.endDate = parsed.data.endDate;
    if (parsed.data.prescribingDoctor !== undefined) med.prescribingDoctor = parsed.data.prescribingDoctor.trim();
    if (parsed.data.instructions !== undefined) {
      med.instructionsEncrypted = encryptSensitive(parsed.data.instructions.trim());
    }
    if (parsed.data.enabled !== undefined) med.enabled = parsed.data.enabled;
    if (parsed.data.paused !== undefined) med.paused = parsed.data.paused;
    if (parsed.data.discontinued !== undefined) {
      med.discontinued = parsed.data.discontinued;
      if (parsed.data.discontinued) med.enabled = false;
    }
    med.updatedAt = new Date().toISOString();

    addAuditLog(store, auditRole(actor), actor.name, 'FAMILY_MED_UPDATED', med.id, 'Changed a medicine');
    await store.save();
    res.json({ ok: true, id: med.id });
  }));

  // 3. Dose Acknowledgement (Taken / Snooze / Skip)
  router.post('/doses/ack', route(async (req, res) => {
    const actor = actorOf(req);
    if (actor.role === 'caregiver') {
      return res.status(403).json({ error: 'Caregivers cannot acknowledge doses on behalf of a member.' });
    }

    const schema = z.object({
      memberId: z.string().min(2),
      medicineId: z.string().min(2),
      scheduledTime: timeOfDay,
      date: day,
      status: z.enum(['taken', 'snoozed', 'skipped', 'missed']),
      snoozeMinutes: z.number().int().min(5).max(15).optional(),
      note: z.string().max(200).optional(),
      answeredAt: pastMoment.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid dose acknowledgement.' });

    const { memberId, medicineId, date, scheduledTime } = parsed.data;
    const thisDose = { memberId, medicineId, date, scheduledTime };
    const store = await load({
      familyMembers: { where: { _id: parsed.data.memberId, familyGroupId: actor.familyGroupId } },
      familyMedicines: { where: { _id: parsed.data.medicineId, memberId: parsed.data.memberId } },
      familyDoseLogs: { where: thisDose },
      familyDeliveries: { where: thisDose },
    });
    const member = store.familyMembers.find(
      (m) => m.id === parsed.data.memberId && m.familyGroupId === actor.familyGroupId
    );
    if (!member) return res.status(404).json({ error: 'Family member not found.' });
    if (actor.role === 'family_member' && actor.memberId !== member.id) {
      return res.status(403).json({ error: 'You can only acknowledge your own doses.' });
    }
    if (actor.role === 'owner' && !canOwnerManageMember(member)) {
      return res.status(403).json({ error: 'This family member has not consented to schedule sharing.' });
    }

    const med = store.familyMedicines.find(
      (m) => m.id === parsed.data.medicineId && m.memberId === member.id
    );
    if (!med) return res.status(404).json({ error: 'Medicine not found.' });

    const now = new Date().toISOString();
    const snoozeMins = parsed.data.status === 'snoozed' ? parsed.data.snoozeMinutes || 10 : undefined;
    const at = answerTime(parsed.data.answeredAt);
    const snoozedUntil = snoozeMins ? snoozeEnd(at, snoozeMins) : undefined;

    let log = store.familyDoseLogs.find(
      (l) =>
        l.memberId === member.id &&
        l.medicineId === med.id &&
        l.date === parsed.data.date &&
        l.scheduledTime === parsed.data.scheduledTime
    );

    if (!log && !med.reminderTimes.includes(scheduledTime) && store.familyDeliveries.length === 0) {
      return res.status(400).json({ error: 'This medicine has no dose at that time.' });
    }
    if (log && keepsSavedAnswer(log, parsed.data.status, at)) {
      return res.json({ ok: true, log: { id: log.id, status: log.status, snoozedUntil: log.snoozedUntil } });
    }

    if (log) {
      log.answeredAt = at.toISOString();
      log.status = parsed.data.status;
      log.snoozeMinutes = snoozeMins;
      log.snoozedUntil = snoozedUntil;
      log.loggedAt = now;
      log.acknowledgedByMemberId = actor.memberId;
      if (parsed.data.note) log.noteEncrypted = encryptSensitive(parsed.data.note);
    } else {
      log = {
        id: makeId('flog'),
        familyGroupId: member.familyGroupId,
        memberId: member.id,
        medicineId: med.id,
        medicineName: med.name,
        prescribedDose: med.prescribedDose,
        scheduledTime: parsed.data.scheduledTime,
        date: parsed.data.date,
        status: parsed.data.status,
        snoozeMinutes: snoozeMins,
        snoozedUntil,
        acknowledgedByMemberId: actor.memberId,
        noteEncrypted: parsed.data.note ? encryptSensitive(parsed.data.note) : undefined,
        loggedAt: now,
        answeredAt: at.toISOString(),
      };
      store.familyDoseLogs.unshift(log);
    }

    // Update notification delivery status history
    for (const del of store.familyDeliveries) {
      if (
        del.memberId === member.id &&
        del.medicineId === med.id &&
        del.date === parsed.data.date &&
        del.scheduledTime === parsed.data.scheduledTime &&
        del.kind === 'dose_reminder'
      ) {
        del.status =
          parsed.data.status === 'taken'
            ? 'acknowledged'
            : parsed.data.status === 'snoozed'
              ? 'snoozed'
              : parsed.data.status === 'skipped'
                ? 'skipped'
                : 'missed';
        del.acknowledgedAt = now;
      }
    }

    await store.save();

    broadcastFamilyEvent(
      member.familyGroupId,
      'dose_updated',
      {
        memberId: member.id,
        medicineId: med.id,
        date: parsed.data.date,
        scheduledTime: parsed.data.scheduledTime,
        status: parsed.data.status,
      },
      [member.id],
      member.consent.shareAdherenceReports,
      member.consent.shareAdherenceReports
    );

    res.json({ ok: true, log: { id: log.id, status: log.status, snoozedUntil: log.snoozedUntil } });
  }));

  // Trigger a live test reminder specifically to a member's phone/stream
  router.post('/members/:id/test-alert', route(async (req, res) => {
    const actor = actorOf(req);

    const store = await load({ familyMembers: { where: { _id: req.params.id, familyGroupId: actor.familyGroupId } } }, ['familyDeliveries']);
    const member = store.familyMembers.find((m) => m.id === req.params.id && m.familyGroupId === actor.familyGroupId);
    if (!member) return res.status(404).json({ error: 'Member not found.' });
    if (actor.role === 'caregiver' || (actor.role === 'family_member' && actor.memberId !== member.id)) {
      return res.status(403).json({ error: 'Not allowed.' });
    }
    if (actor.role === 'owner' && !canOwnerManageMember(member)) {
      return res.status(403).json({ error: 'This family member has not consented to schedule sharing.' });
    }

    const { date } = todayInTz(member.timezone || 'Asia/Kolkata');
    const nowTime = new Date().toTimeString().slice(0, 5);
    const delivery: FamilyNotificationDelivery = {
      id: makeId('fdel'),
      dedupeKey: `test:${member.id}:${Date.now()}`,
      familyGroupId: member.familyGroupId,
      memberId: member.id,
      targetRole: member.role,
      recipientLabel: `${member.name} (${member.phoneMasked})`,
      medicineId: 'test',
      medicineName: 'Test Medicine Reminder',
      prescribedDose: '1 tablet',
      scheduledTime: nowTime,
      date,
      kind: 'dose_reminder',
      channel: 'device_stream',
      status: 'delivered',
      createdAt: new Date().toISOString(),
      deliveredAt: new Date().toISOString(),
    };
    store.familyDeliveries.unshift(delivery);
    await store.save();

    broadcastFamilyEvent(
      member.familyGroupId,
      'reminder',
      {
        id: delivery.id,
        kind: 'dose_reminder',
        memberId: member.id,
        memberName: member.name,
        medicineId: 'test',
        medicineName: 'Test Medicine Reminder',
        prescribedDose: '1 tablet (demo check)',
        foodTiming: 'after_food',
        scheduledTime: nowTime,
        date,
      },
      [member.id],
      actor.role === 'owner' && !actor.memberId,
      false
    );

    res.json({ ok: true, deliveryId: delivery.id });
  }));

  // Adherence report (7-day breakdown per consented member)
  router.get('/reports', route(async (req, res) => {
    const actor = actorOf(req);

    const days = req.query.range === 'monthly' ? 30 : 7;
    const { familyGroupId } = actor;
    const [familyMembers, familyMedicines, familyDoseLogs] = await Promise.all([
      findRecords('familyMembers', { familyGroupId }),
      findRecords('familyMedicines', { familyGroupId }),
      findRecords('familyDoseLogs', { familyGroupId, date: { $gte: daysAgo(days) } }),
    ]);
    const store = { familyMembers, familyMedicines, familyDoseLogs };
    const members = store.familyMembers.filter((m) => {
      if (m.familyGroupId !== actor.familyGroupId) return false;
      if (actor.role === 'family_member') return m.id === actor.memberId;
      if (actor.role === 'caregiver') return m.status === 'active' && m.consent.shareAdherenceReports;
      return m.status !== 'revoked' && m.status !== 'declined' && m.consent.shareAdherenceReports;
    });

    const daily: Array<{
      date: string;
      label: string;
      taken: number;
      missed: number;
      skipped: number;
      expected: number;
      adherence: number;
    }> = [];

    // Each person's days follow their own time zone; the labels follow the reader's
    const datesOf = new Map(members.map((m) => [m.id, lastDates(m.timezone, days)]));
    const reader = familyMembers.find((m) => m.id === actor.memberId);
    for (const [i, shownDate] of lastDates(reader?.timezone ?? 'Asia/Kolkata', days).entries()) {
      const label = new Date(`${shownDate}T00:00:00Z`).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      });
      let taken = 0;
      let missed = 0;
      let skipped = 0;
      let expected = 0;

      for (const m of members) {
        const dateStr = datesOf.get(m.id)![i];
        const meds = store.familyMedicines.filter(
          (med) =>
            med.memberId === m.id &&
            med.enabled &&
            !med.discontinued &&
            !med.paused &&
            (!med.startDate || dateStr >= med.startDate) &&
            (!med.endDate || dateStr <= med.endDate)
        );
        for (const med of meds) {
          for (const t of med.reminderTimes) {
            expected += 1;
            const log = store.familyDoseLogs.find(
              (l) => l.memberId === m.id && l.medicineId === med.id && l.date === dateStr && l.scheduledTime === t
            );
            if (log?.status === 'taken') taken += 1;
            else if (log?.status === 'missed') missed += 1;
            else if (log?.status === 'skipped') skipped += 1;
          }
        }
      }

      daily.push({
        date: shownDate,
        label,
        taken,
        missed,
        skipped,
        expected,
        adherence: expected > 0 ? Math.round((taken / expected) * 100) : 0,
      });
    }

    const memberStats = members.map((m) => {
      const mLogs = store.familyDoseLogs.filter((l) => l.memberId === m.id);
      const taken = mLogs.filter((l) => l.status === 'taken').length;
      const missed = mLogs.filter((l) => l.status === 'missed').length;
      const skipped = mLogs.filter((l) => l.status === 'skipped').length;
      const denom = taken + missed + skipped;
      return {
        memberId: m.id,
        name: m.name,
        relationship: m.relationship,
        taken,
        missed,
        skipped,
        adherence: denom > 0 ? Math.round((taken / denom) * 100) : 0,
      };
    });

    res.json({ range: days === 30 ? 'monthly' : 'weekly', daily, memberStats });
  }));

  return router;
}
