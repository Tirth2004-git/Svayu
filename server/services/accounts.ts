import { z } from 'zod';
import { emailLookup, findRecords, load } from '../repositories/records.ts';
import type { UserAccount } from '../types.ts';
import { emailConfigured, sendEmail } from '../utils/email.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { otpConsoleLogEnabled } from '../config.ts';
import type { registerAccountSchema, resetPasswordSchema, signInSchema } from '../validators/auth.ts';
import { addAuditLog } from './audit.ts';
import {
  hashPassword,
  needsNewHash,
  passwordMatches,
  signResetToken,
  signToken,
  verifyResetToken,
  verifyToken,
} from './auth.ts';
import { defaultProfile } from './patientDefaults.ts';
import { sessionEnded } from './sessions.ts';
import { isTestAdminEmail } from './testAdmin.ts';

/** The account a session belongs to, read again each time so that a change to it counts at once. */
export async function accountOf(token: string): Promise<UserAccount | null> {
  const claims = verifyToken(token);
  if (claims?.role !== 'patient' && claims?.role !== 'doctor') return null;
  const [[user], ended] = await Promise.all([
    findRecords('users', { _id: claims.userId, role: claims.role }),
    sessionEnded(token),
  ]);
  if (!user || ended || user.accountStatus === 'disabled') return null;
  return (user.sessionVersion ?? 0) === claims.sessionVersion ? user : null;
}

const sessionFor = ({ id, name, email, role, sessionVersion }: UserAccount) => ({
  token: signToken({ userId: id, role, sessionVersion: sessionVersion ?? 0 }),
  user: { id, name, email, role },
});

export async function registerAccount(input: z.infer<typeof registerAccountSchema>) {
  const email = input.email.toLowerCase();
  const store = await load({ users: { where: { emailLookup: emailLookup(email) } } }, [
    'patientProfiles',
    'auditLogs',
  ]);
  if (store.users.length > 0 || isTestAdminEmail(email)) {
    throw new HttpError(409, 'An account with this email already exists.');
  }
  const isDoctor = input.role === 'doctor';
  if (isDoctor && !input.registrationNumber) {
    throw new HttpError(400, 'Please enter your medical council registration number.');
  }
  const { hash, salt } = await hashPassword(input.password);
  const user: UserAccount = {
    id: makeId(isDoctor ? 'doc' : 'pat'),
    email,
    name: input.name.trim(),
    role: input.role,
    accountStatus: 'active',
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: new Date().toISOString(),
    // Doctors can sign in straight away but see nothing until an admin approves them
    ...(isDoctor ? { doctorStatus: 'pending' as const, registrationNumber: input.registrationNumber } : {}),
  };
  store.users.push(user);
  if (!isDoctor) store.patientProfiles[user.id] = { ...defaultProfile(user.id), fullName: user.name };
  addAuditLog(store, user.role, user.name, 'REGISTER', user.id, `Created ${user.role} account`);
  await store.save();
  return sessionFor(user);
}

export async function signIn(input: z.infer<typeof signInSchema>) {
  const store = await load({ users: { where: { emailLookup: emailLookup(input.email) } } }, ['auditLogs']);
  const user = store.users[0];
  if (!(await passwordMatches(user, input.password))) {
    if (user) {
      addAuditLog(store, user.role, user.name, 'LOGIN_FAILED', user.id, 'Wrong password', { outcome: 'refused' });
      await store.save();
    }
    throw new HttpError(401, 'Invalid email or password.');
  }
  if (user.accountStatus === 'disabled') throw new HttpError(403, 'This account has been disabled.');
  if (needsNewHash(user.passwordHash)) {
    const { hash, salt } = await hashPassword(input.password);
    Object.assign(user, { passwordHash: hash, passwordSalt: salt });
  }
  addAuditLog(store, user.role, user.name, 'LOGIN', user.id, 'User signed in', { actorId: user.id });
  await store.save();
  return sessionFor(user);
}

/** The link is built from APP_URL only. A request's own host name could be chosen by an attacker. */
export function checkRecoveryAvailable(): void {
  if (!process.env.APP_URL?.trim() || !(emailConfigured() || otpConsoleLogEnabled())) {
    throw new HttpError(503, 'Password recovery by email is not set up on the server yet.');
  }
}

/** Runs after the answer has been sent, so neither its result nor its timing shows who has an account. */
export async function sendResetLink(email: string): Promise<void> {
  const store = await load({ users: { where: { emailLookup: emailLookup(email) } } }, ['auditLogs']);
  const user = store.users[0];
  if (!user || user.accountStatus === 'disabled') return;
  const token = signResetToken(user.id, user.sessionVersion ?? 0);
  // After "#", so that the token is never sent to a server or written to a log
  const link = `${new URL(process.env.APP_URL!.trim()).origin}/#reset=${token}`;
  addAuditLog(store, user.role, user.name, 'PASSWORD_RESET_REQUESTED', user.id, 'Sent a reset link');
  await store.save();
  if (!emailConfigured()) return console.log(`[Svayu dev reset link] ${link}`);
  await sendEmail(
    user.email,
    'Reset your Svayu password',
    `Open this link within 30 minutes to choose a new password:\n\n${link}\n\nIf you did not ask for this, ignore this email. Your password stays the same.`,
  );
}

/** Also ends every session of the account, in case someone else was using it. */
export async function resetPassword(input: z.infer<typeof resetPasswordSchema>) {
  const claims = verifyResetToken(input.token);
  const store = await load({ users: { where: { _id: claims?.userId ?? '' } } }, ['auditLogs']);
  const user = store.users[0];
  const version = user?.sessionVersion ?? 0;
  if (!claims || !user || user.accountStatus === 'disabled' || version !== claims.sessionVersion) {
    throw new HttpError(400, 'This link has expired or was already used. Please ask for a new one.');
  }
  const { hash, salt } = await hashPassword(input.password);
  Object.assign(user, { passwordHash: hash, passwordSalt: salt, sessionVersion: version + 1 });
  addAuditLog(store, user.role, user.name, 'PASSWORD_RESET', user.id, 'Password changed, all sessions ended', {
    actorId: user.id,
  });
  await store.save();
  return { ok: true };
}
