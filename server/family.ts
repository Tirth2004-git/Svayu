import crypto from 'crypto';
import express from 'express';
import { z } from 'zod';
import { getServerSecurityStatus, sendSmsWebhook } from './config.ts';
import { addAuditLog, hashPassword, makeId, readStore, verifyPassword, verifyToken, writeStore } from './store.ts';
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

const PRIMARY_OWNER_ID = 'patient-primary';
const FAMILY_TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// ---------- AES-256-GCM Encryption Helpers ----------
function getEncryptionKey(): Buffer | null {
  const raw = process.env.HEALTH_DATA_ENCRYPTION_KEY?.trim();
  if (!raw || raw.length < 16) return null;
  return crypto.createHash('sha256').update(raw).digest();
}

export function isEncryptionConfigured(): boolean {
  return getEncryptionKey() !== null;
}

export function encryptSensitive(plaintext: string): string {
  const value = String(plaintext || '');
  if (!value) return '';
  const key = getEncryptionKey();
  if (!key) return value; // Transparent preview mode when env key isn't set
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSensitive(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith('enc:v1:')) return stored;
  const key = getEncryptionKey();
  if (!key) return '[Encrypted — configure HEALTH_DATA_ENCRYPTION_KEY]';
  const parts = stored.split(':');
  if (parts.length !== 5) return '';
  try {
    const iv = Buffer.from(parts[2], 'base64url');
    const tag = Buffer.from(parts[3], 'base64url');
    const ciphertext = Buffer.from(parts[4], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return '[Unable to decrypt record]';
  }
}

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

// ---------- Family Session Tokens (HMAC-SHA256) ----------
interface FamilyTokenClaims {
  scope: 'family';
  userId: string;
  familyGroupId: string;
  role: FamilyRole;
  memberId?: string;
  name: string;
  exp: number;
}

function signFamilyToken(claims: Omit<FamilyTokenClaims, 'scope' | 'exp'>): string {
  const payload: FamilyTokenClaims = {
    ...claims,
    scope: 'family',
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', FAMILY_TOKEN_SECRET).update(body).digest('base64url');
  return `fam.${body}.${sig}`;
}

function verifyFamilyToken(token: string): FamilyTokenClaims | null {
  if (!token.startsWith('fam.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  const expected = crypto.createHmac('sha256', FAMILY_TOKEN_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as FamilyTokenClaims;
    if (parsed.scope !== 'family' || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface ResolvedActor {
  userId: string;
  familyGroupId: string;
  role: FamilyRole;
  memberId?: string;
  name: string;
  invalidToken?: boolean;
}

function resolveFamilyActor(req: express.Request): ResolvedActor {
  const header = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const rawToken =
    header && header.startsWith('Bearer ') ? header.slice(7).trim() : queryToken || '';

  if (!rawToken) {
    return {
      userId: PRIMARY_OWNER_ID,
      familyGroupId: PRIMARY_OWNER_ID,
      role: 'owner',
      name: 'Family Owner',
    };
  }

  const famClaims = verifyFamilyToken(rawToken);
  if (famClaims) {
    return {
      userId: famClaims.userId,
      familyGroupId: famClaims.familyGroupId,
      role: famClaims.role,
      memberId: famClaims.memberId,
      name: famClaims.name,
    };
  }

  const userClaims = verifyToken(rawToken);
  if (userClaims && userClaims.role === 'patient') {
    return {
      userId: userClaims.userId,
      familyGroupId: userClaims.userId,
      role: 'owner',
      name: userClaims.name,
    };
  }

  return {
    userId: '',
    familyGroupId: '',
    role: 'family_member',
    name: '',
    invalidToken: true,
  };
}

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

// ---------- Real-Time SSE Delivery Hub ----------
interface SseClient {
  id: string;
  res: express.Response;
  actor: ResolvedActor;
}

const sseClients = new Map<string, SseClient>();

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
export function runFamilyReminderTick() {
  const store = readStore();
  let dirty = false;
  const nowMs = Date.now();

  for (const med of store.familyMedicines) {
    if (!med.enabled || med.paused || med.discontinued) continue;
    const member = store.familyMembers.find((m) => m.id === med.memberId);
    if (!member || member.status !== 'active') continue;

    const { date, minutes } = todayInTz(member.timezone || 'Asia/Kolkata');
    if (med.startDate && date < med.startDate) continue;
    if (med.endDate && date > med.endDate) continue;

    for (const scheduledTime of med.reminderTimes) {
      const schedMins = hhmmToMinutes(scheduledTime);
      const diff = minutes - schedMins;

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

      // 1. Send reminder to the member's own registered device(s)
      if ((diff >= 0 && diff <= 15 && !existingLog) || snoozeExpired) {
        const dedupeKey = snoozeExpired
          ? `dose:${member.id}:${med.id}:${date}:${scheduledTime}:snooze:${existingLog?.snoozedUntil}`
          : `dose:${member.id}:${med.id}:${date}:${scheduledTime}`;
        if (!store.familyDeliveries.some((d) => d.dedupeKey === dedupeKey)) {
          const onlineDevices = store.familyDevices.filter(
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
          dirty = true;

          broadcastFamilyEvent(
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
          );
        }
      }

      // 2. Mark missed after 30 minutes & send caregiver alert ONLY with consent
      if (diff >= 30 && diff <= 240 && (!existingLog || existingLog.status === 'pending' || snoozeExpired)) {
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
          dirty = true;
        } else if (existingLog.status !== 'missed') {
          existingLog.status = 'missed';
          existingLog.loggedAt = new Date().toISOString();
          dirty = true;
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
          dirty = true;

          if (hasConsent) {
            const caregiverIds = store.familyMembers
              .filter(
                (m) =>
                  m.familyGroupId === member.familyGroupId &&
                  m.role === 'caregiver' &&
                  m.status === 'active'
              )
              .map((m) => m.id);
            broadcastFamilyEvent(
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
            );
          }
        }
      }
    }
  }

  if (dirty) {
    if (store.familyDeliveries.length > 500) {
      store.familyDeliveries = store.familyDeliveries.slice(0, 500);
    }
    writeStore(store);
  }
}

let dispatcherStarted = false;
export function startFamilyDispatcher() {
  if (dispatcherStarted) return;
  dispatcherStarted = true;
  setInterval(() => {
    try {
      runFamilyReminderTick();
    } catch (err) {
      console.error('[Svayu Family Dispatcher Error]', err);
    }
  }, 30_000);
}

// ---------- Express Router ----------
export function createFamilyRouter() {
  const router = express.Router();

  // Real-time SSE stream for cross-device notification delivery
  router.get('/stream', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const clientId = makeId('sse');
    sseClients.set(clientId, { id: clientId, res, actor });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, role: actor.role, memberId: actor.memberId })}\n\n`);

    // Refresh device heartbeat if member is connected
    if (actor.memberId) {
      const store = readStore();
      const device = store.familyDevices.find((d) => d.memberId === actor.memberId);
      if (device) {
        device.lastSeenAt = new Date().toISOString();
        writeStore(store);
      }
    }

    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(ping);
        sseClients.delete(clientId);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(ping);
      sseClients.delete(clientId);
    });
  });

  // Main family overview payload (strictly RBAC & consent filtered)
  router.get('/overview', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });

    // Run a non-blocking tick so statuses stay accurate immediately
    runFamilyReminderTick();

    const store = readStore();
    const { date: today, minutes: nowMins } = todayInTz('Asia/Kolkata');

    const groupMembers = store.familyMembers.filter((m) => m.familyGroupId === actor.familyGroupId);

    // Filter visible members based on role
    const visibleMembers =
      actor.role === 'family_member'
        ? groupMembers.filter((m) => m.id === actor.memberId)
        : groupMembers;

    const membersPublic = visibleMembers.map((m) => {
      const devices = store.familyDevices
        .filter((d) => d.memberId === m.id)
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
        phoneMasked: m.phoneMasked,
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
          if (actor.role === 'caregiver') return m.consent.shareAdherenceReports;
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
            : m.status !== 'revoked' && m.status !== 'declined' && m.consent.shareAdherenceReports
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
      if (med.startDate && today < med.startDate) continue;
      if (med.endDate && today > med.endDate) continue;
      const member = visibleMembers.find((m) => m.id === med.memberId);
      if (!member) continue;
      for (const hhmm of med.reminderTimes) {
        const log = visibleLogs.find(
          (l) =>
            l.memberId === med.memberId &&
            l.medicineId === med.id &&
            l.date === today &&
            l.scheduledTime === hhmm
        );
        let status: FamilyDoseStatus = log?.status || 'pending';
        if (!log && nowMins - hhmmToMinutes(hhmm) > 30) {
          status = 'missed';
        }
        todaySchedule.push({
          key: `${med.memberId}:${med.id}:${today}:${hhmm}`,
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
          return Boolean(member?.consent.missedDoseAlertsToCaregivers && d.kind === 'caregiver_missed_alert');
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
          return d.kind === 'dose_reminder' && d.date === today && (d.status === 'delivered' || d.status === 'queued');
        }
        return d.kind === 'caregiver_missed_alert' && d.date === today && d.status === 'delivered';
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
      today,
      members: membersPublic,
      todaySchedule,
      medicines: visibleMedicines,
      doseLogs: visibleLogs,
      deliveries: visibleDeliveries,
      alerts,
      summary: { taken, pending, missed, skipped, snoozed, total, adherencePercent },
    });
  });

  // 1. Add Family Member & Generate OTP Invitation
  const inviteSchema = z.object({
    name: z.string().min(2).max(100),
    relationship: z.string().min(2).max(60),
    phone: z.string().min(8).max(20),
    role: z.enum(['family_member', 'caregiver']).default('family_member'),
    language: z.enum(['en', 'gu', 'hi']).default('en'),
    timezone: z.string().min(3).max(60).default('Asia/Kolkata'),
  });

  router.post('/members/invite', async (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });
    if (actor.role !== 'owner') {
      return res.status(403).json({ error: 'Only the family owner can invite new members.' });
    }

    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid name, relationship, and mobile number.' });
    }

    const store = readStore();
    const phoneE164 = normalizePhone(parsed.data.phone);
    if (phoneE164.replace(/\D/g, '').length < 10) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
    }
    const pHash = hashPhone(phoneE164);

    if (
      store.familyMembers.some(
        (m) => m.familyGroupId === actor.familyGroupId && m.phoneHash === pHash && m.status !== 'revoked'
      )
    ) {
      return res.status(409).json({ error: 'This mobile number is already connected or invited in your family.' });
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
      phoneHash: pHash,
      phoneMasked: maskPhone(phoneE164),
      phoneEncrypted: encryptSensitive(phoneE164),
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
    const { hash: codeHash, salt: codeSalt } = hashPassword(otpPlain);
    const challenge: FamilyOtpChallenge = {
      id: makeId('fotp'),
      memberId,
      phoneHash: pHash,
      codeHash,
      codeSalt,
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      attempts: 0,
      maxAttempts: 5,
      used: false,
      createdAt: now,
    };

    store.familyMembers.unshift(member);
    store.familyOtpChallenges.unshift(challenge);

    const smsResult = await sendSmsWebhook(
      phoneE164,
      `Svayu Family Care Invite: Code ${inviteCode}, OTP ${otpPlain} (valid 10 mins). Accept only if you know the sender.`
    );
    const smsSent = smsResult.sent;

    store.familyDeliveries.unshift({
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
      channel: smsSent ? 'sms_webhook' : 'local_notification',
      status: smsSent ? 'delivered' : 'queued',
      createdAt: now,
      deliveredAt: smsSent ? now : undefined,
    });

    addAuditLog(
      store,
      'patient',
      actor.name,
      'FAMILY_INVITE',
      memberId,
      `Invited ${member.name} (${member.role}) · smsSent=${smsSent}`
    );
    writeStore(store);

    res.status(201).json({
      member: {
        id: member.id,
        name: member.name,
        relationship: member.relationship,
        phoneMasked: member.phoneMasked,
        role: member.role,
        status: member.status,
        inviteCode: member.inviteCode,
      },
      smsSent,
      smsError: smsResult.sent ? undefined : smsResult.error,
      // When SMS gateway is not configured in preview, return OTP clearly flagged for manual testing
      previewOtp: smsSent ? undefined : otpPlain,
      expiresInMinutes: 10,
    });
  });

  // Resend OTP for an existing invited/active member (for login on their own phone)
  router.post('/otp/send', async (req, res) => {
    const schema = z.object({ phone: z.string().min(8).max(20) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid mobile number.' });

    const store = readStore();
    const phoneE164 = normalizePhone(parsed.data.phone);
    const pHash = hashPhone(phoneE164);
    const member = store.familyMembers.find((m) => m.phoneHash === pHash && m.status !== 'revoked');
    if (!member) {
      return res.status(404).json({ error: 'No active or pending invitation found for this mobile number.' });
    }

    // Invalidate older unused OTPs for this member
    for (const c of store.familyOtpChallenges) {
      if (c.memberId === member.id && !c.used) c.used = true;
    }

    const otpPlain = String(crypto.randomInt(100000, 1000000));
    const { hash: codeHash, salt: codeSalt } = hashPassword(otpPlain);
    store.familyOtpChallenges.unshift({
      id: makeId('fotp'),
      memberId: member.id,
      phoneHash: pHash,
      codeHash,
      codeSalt,
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      attempts: 0,
      maxAttempts: 5,
      used: false,
      createdAt: new Date().toISOString(),
    });

    const smsResult = await sendSmsWebhook(
      phoneE164,
      `Svayu OTP: ${otpPlain}. Valid for 10 minutes. Do not share with anyone.`
    );
    writeStore(store);

    res.json({
      ok: true,
      memberName: member.name,
      role: member.role,
      smsSent: smsResult.sent,
      smsError: smsResult.sent ? undefined : smsResult.error,
      previewOtp: smsResult.sent ? undefined : otpPlain,
    });
  });

  // Verify OTP, issue individual family session token (never Owner token!)
  router.post('/otp/verify', (req, res) => {
    const schema = z.object({
      phone: z.string().min(8).max(20),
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
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter your mobile number and 6-digit OTP.' });

    const store = readStore();
    const phoneE164 = normalizePhone(parsed.data.phone);
    const pHash = hashPhone(phoneE164);

    const member = store.familyMembers.find((m) => m.phoneHash === pHash && m.status !== 'revoked');
    if (!member) {
      return res.status(404).json({ error: 'No matching family invitation found for this mobile number.' });
    }

    const challenge = store.familyOtpChallenges.find((c) => c.memberId === member.id && !c.used);
    if (!challenge) {
      return res.status(400).json({ error: 'No active OTP found. Please request a new OTP.' });
    }
    if (new Date(challenge.expiresAt).getTime() < Date.now()) {
      challenge.used = true;
      writeStore(store);
      return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      challenge.used = true;
      writeStore(store);
      return res.status(429).json({ error: 'Too many invalid attempts. Please request a new OTP.' });
    }

    challenge.attempts += 1;
    const valid = verifyPassword(parsed.data.otp, challenge.codeHash, challenge.codeSalt);
    if (!valid) {
      writeStore(store);
      return res.status(401).json({
        error: `Incorrect OTP. ${challenge.maxAttempts - challenge.attempts} attempts remaining.`,
      });
    }

    challenge.used = true;
    const now = new Date().toISOString();
    const linkedUserId = member.linkedUserId || `fusr-${member.id}`;
    member.linkedUserId = linkedUserId;

    if (parsed.data.acceptInvitation !== false && (member.status === 'invited' || member.status === 'otp_verified')) {
      member.status = 'active';
      member.acceptedAt = now;
    } else if (member.status === 'invited') {
      member.status = 'otp_verified';
    }

    if (parsed.data.consent) {
      member.consent = {
        ...parsed.data.consent,
        updatedAt: now,
      };
    }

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

    addAuditLog(store, 'patient', member.name, 'FAMILY_OTP_VERIFIED', member.id, `Verified OTP (${member.status})`);
    writeStore(store);

    const token = signFamilyToken({
      userId: linkedUserId,
      familyGroupId: member.familyGroupId,
      role: member.role,
      memberId: member.id,
      name: member.name,
    });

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
  });

  // Accept or decline invitation
  router.post('/members/:id/respond', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });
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

    const store = readStore();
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
    if (parsed.data.consent) member.consent = { ...parsed.data.consent, updatedAt: now };

    addAuditLog(store, 'patient', member.name, 'FAMILY_INVITE_RESPONSE', member.id, parsed.data.decision);
    writeStore(store);
    res.json({ ok: true, status: member.status, consent: member.consent });
  });

  // Update Consent Settings (Family Member controls their own consent)
  router.put('/members/:id/consent', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });
    const schema = z.object({
      shareScheduleWithOwner: z.boolean(),
      shareAdherenceReports: z.boolean(),
      missedDoseAlertsToCaregivers: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid consent settings.' });

    const store = readStore();
    const member = store.familyMembers.find((m) => m.id === req.params.id && m.familyGroupId === actor.familyGroupId);
    if (!member) return res.status(404).json({ error: 'Family member not found.' });

    if (actor.role === 'caregiver') {
      return res.status(403).json({ error: 'Caregivers cannot modify consent settings.' });
    }
    if (actor.role === 'family_member' && actor.memberId !== member.id) {
      return res.status(403).json({ error: 'You can only edit your own consent settings.' });
    }

    const nextConsent: FamilyConsent = {
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    member.consent = nextConsent;
    addAuditLog(
      store,
      'patient',
      actor.name,
      'FAMILY_CONSENT_UPDATED',
      member.id,
      `schedule=${nextConsent.shareScheduleWithOwner}, reports=${nextConsent.shareAdherenceReports}, missedAlerts=${nextConsent.missedDoseAlertsToCaregivers}`
    );
    writeStore(store);
    res.json({ ok: true, consent: nextConsent });
  });

  // Revoke Access Anytime (Owner OR the Family Member themselves)
  router.post('/members/:id/revoke', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });

    const store = readStore();
    const member = store.familyMembers.find((m) => m.id === req.params.id && m.familyGroupId === actor.familyGroupId);
    if (!member) return res.status(404).json({ error: 'Family member not found.' });
    if (actor.role === 'caregiver' || (actor.role === 'family_member' && actor.memberId !== member.id)) {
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
    addAuditLog(store, 'patient', actor.name, 'FAMILY_ACCESS_REVOKED', member.id, 'Access & sharing revoked immediately');
    writeStore(store);
    res.json({ ok: true, status: 'revoked' });
  });

  // Register individual device (for notifications on member's own phone)
  router.post('/devices/register', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });
    const schema = z.object({
      memberId: z.string().optional(),
      label: z.string().min(2).max(80),
      platform: z.enum(['android', 'ios', 'web']).default('android'),
      notificationsEnabled: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide a valid device label.' });

    const store = readStore();
    const targetMemberId = actor.memberId || parsed.data.memberId;
    if (!targetMemberId) return res.status(400).json({ error: 'Select a family member to register this device.' });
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
    writeStore(store);
    res.json({ ok: true, device });
  });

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
    reminderTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1).max(8),
    foodTiming: z.enum(['before_food', 'after_food', 'with_food']).default('after_food'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal('')]).default(''),
    prescribingDoctor: z.string().max(100).default(''),
    instructions: z.string().max(300).default(''),
  });

  router.post('/medicines', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });
    if (actor.role === 'caregiver') {
      return res.status(403).json({ error: 'Caregivers have view-only access and cannot add medicines.' });
    }
    const parsed = medSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check medicine name, dosage, dates, and HH:mm times.' });

    const store = readStore();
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
    addAuditLog(store, 'patient', actor.name, 'FAMILY_MED_ADDED', med.id, `${med.name} for ${member.name}`);
    writeStore(store);
    res.status(201).json({ id: med.id, medicine: { ...med, instructions: parsed.data.instructions.trim() } });
  });

  router.put('/medicines/:id', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });
    if (actor.role === 'caregiver') {
      return res.status(403).json({ error: 'Caregivers cannot modify prescribed medicines.' });
    }

    const store = readStore();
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

    addAuditLog(store, 'patient', actor.name, 'FAMILY_MED_UPDATED', med.id, `Updated ${med.name}`);
    writeStore(store);
    res.json({ ok: true, id: med.id });
  });

  // 3. Dose Acknowledgement (Taken / Snooze / Skip)
  router.post('/doses/ack', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });
    if (actor.role === 'caregiver') {
      return res.status(403).json({ error: 'Caregivers cannot acknowledge doses on behalf of a member.' });
    }

    const schema = z.object({
      memberId: z.string().min(2),
      medicineId: z.string().min(2),
      scheduledTime: z.string().regex(/^\d{2}:\d{2}$/),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.enum(['taken', 'snoozed', 'skipped', 'missed']),
      snoozeMinutes: z.number().int().min(5).max(15).optional(),
      note: z.string().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid dose acknowledgement.' });

    const store = readStore();
    const member = store.familyMembers.find(
      (m) => m.id === parsed.data.memberId && m.familyGroupId === actor.familyGroupId
    );
    if (!member) return res.status(404).json({ error: 'Family member not found.' });
    if (actor.role === 'family_member' && actor.memberId !== member.id) {
      return res.status(403).json({ error: 'You can only acknowledge your own doses.' });
    }

    const med = store.familyMedicines.find(
      (m) => m.id === parsed.data.medicineId && m.memberId === member.id
    );
    if (!med) return res.status(404).json({ error: 'Medicine not found.' });

    const now = new Date().toISOString();
    const snoozeMins = parsed.data.status === 'snoozed' ? parsed.data.snoozeMinutes || 10 : undefined;
    const snoozedUntil = snoozeMins ? new Date(Date.now() + snoozeMins * 60_000).toISOString() : undefined;

    let log = store.familyDoseLogs.find(
      (l) =>
        l.memberId === member.id &&
        l.medicineId === med.id &&
        l.date === parsed.data.date &&
        l.scheduledTime === parsed.data.scheduledTime
    );

    if (log) {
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

    writeStore(store);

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
  });

  // Trigger a live test reminder specifically to a member's phone/stream
  router.post('/members/:id/test-alert', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });

    const store = readStore();
    const member = store.familyMembers.find((m) => m.id === req.params.id && m.familyGroupId === actor.familyGroupId);
    if (!member) return res.status(404).json({ error: 'Member not found.' });
    if (actor.role === 'caregiver' || (actor.role === 'family_member' && actor.memberId !== member.id)) {
      return res.status(403).json({ error: 'Not allowed.' });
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
    writeStore(store);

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
  });

  // Adherence report (7-day breakdown per consented member)
  router.get('/reports', (req, res) => {
    const actor = resolveFamilyActor(req);
    if (actor.invalidToken) return res.status(401).json({ error: 'Invalid or expired session token.' });

    const store = readStore();
    const days = req.query.range === 'monthly' ? 30 : 7;
    const members = store.familyMembers.filter((m) => {
      if (m.familyGroupId !== actor.familyGroupId) return false;
      if (actor.role === 'family_member') return m.id === actor.memberId;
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

    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000);
      const dateStr = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      let taken = 0;
      let missed = 0;
      let skipped = 0;
      let expected = 0;

      for (const m of members) {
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
        date: dateStr,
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
  });

  return router;
}
