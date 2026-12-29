/** Proves that a patient reads the email address they sign in with, using a six-digit code sent to it. */
import crypto from 'crypto';
import { otpConsoleLogEnabled } from '../config.ts';
import { load } from '../repositories/records.ts';
import {
  checkEmailAvailable,
  CODE_MS,
  COOLDOWN_MS,
  emailConfigured,
  MAX_CODE_ATTEMPTS,
  refuseWhileCooling,
  requireDelivered,
  sendEmail,
} from '../utils/email.ts';
import { verificationEmail } from '../utils/emailTemplates.ts';
import { HttpError } from '../utils/http.ts';
import { addAuditLog } from './audit.ts';
import { hashPassword, verifyPassword } from './auth.ts';


const account = async (userId: string) => {
  const store = await load({ users: { where: { _id: userId } } }, ['auditLogs'], userId);
  return { store, user: store.users[0] };
};

export async function emailStatus(userId: string) {
  const { user } = await account(userId);
  return {
    email: user.email,
    verified: Boolean(user.emailVerifiedAt),
    verifiedAt: user.emailVerifiedAt ?? null,
    available: emailConfigured() || otpConsoleLogEnabled(),
  };
}

export async function sendEmailCode(userId: string) {
  await checkEmailAvailable('Sending email is not set up on the server yet.');
  const { store, user } = await account(userId);
  if (user.emailVerifiedAt) throw new HttpError(409, 'This email address is already verified.');
  if (user.emailCode?.sentAt) refuseWhileCooling(Date.parse(user.emailCode.sentAt));
  const code = String(crypto.randomInt(1_000_000)).padStart(6, '0');
  // A new code replaces the one before it
  const now = Date.now();
  user.emailCode = {
    ...(await hashPassword(code)),
    expiresAt: new Date(now + CODE_MS).toISOString(),
    attempts: 0,
    sentAt: new Date(now).toISOString(),
  };
  await store.save();
  const delivery = await sendEmail(user.email, verificationEmail(code, CODE_MS), `[Svayu dev email code] ${code}`);
  if (delivery === 'failed') {
    delete user.emailCode; // It never went out, so asking again need not wait
    await store.save();
  }
  requireDelivered(delivery);
  return { ok: true, minutes: CODE_MS / 60_000, resendInSeconds: COOLDOWN_MS / 1000 };
}

export async function confirmEmail(userId: string, code: string) {
  const { store, user } = await account(userId);
  const sent = user.emailCode;
  if (!sent || Date.parse(sent.expiresAt) < Date.now() || sent.attempts >= MAX_CODE_ATTEMPTS) {
    throw new HttpError(400, 'This code has expired. Please ask for a new one.');
  }
  if (!(await verifyPassword(code, sent.hash, sent.salt))) {
    sent.attempts += 1;
    await store.save();
    throw new HttpError(403, 'That code is not correct.');
  }
  user.emailVerifiedAt = new Date().toISOString();
  delete user.emailCode;
  addAuditLog(store, user.role, user.name, 'EMAIL_VERIFIED', user.id, 'Email address verified', { actorId: user.id });
  await store.save();
  return emailStatus(userId);
}
