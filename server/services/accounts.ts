import { z } from 'zod';
import { emailLookup, findRecords, load } from '../repositories/records.ts';
import type { UserAccount } from '../types.ts';
import { checkEmailAvailable, COOLDOWN_MS, sendEmail } from '../utils/email.ts';
import { resetEmail } from '../utils/emailTemplates.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import type { registerAccountSchema, resetPasswordSchema, signInSchema } from '../validators/auth.ts';
import { addAuditLog } from './audit.ts';
import {
  hashPassword,
  needsNewHash,
  passwordMatches,
  RESET_MS,
  signResetToken,
  signToken,
  verifyResetToken,
  verifyToken,
} from './auth.ts';
import { defaultProfile } from './patientDefaults.ts';
import { audienceOf, isOfficialAdminEmail } from './roles.ts';
import { accessExpiry, type Device, forgetSessions, openSession, sessionEnded, type SessionRecord } from './sessions.ts';
import { twoFactorOn, useCode } from './twoFactor.ts';

/** The account a session belongs to, read again each time so that a change to it counts at once. */
export async function accountOf(token: string, options?: { evenExpired: boolean }): Promise<UserAccount | null> {
  const claims = verifyToken(token, options);
  if (!claims) return null;
  const [[user], ended] = await Promise.all([
    findRecords('users', { _id: claims.userId }),
    sessionEnded(token),
  ]);
  if (!user || ended || user.role !== claims.role || user.accountStatus === 'disabled') return null;
  return (user.sessionVersion ?? 0) === claims.sessionVersion ? user : null;
}

/** What the person's own browser may know about the account. */
export function publicUser({ id, name, email, role, doctorStatus }: UserAccount) {
  return { id, name, email, role, ...(doctorStatus ? { doctorStatus } : {}) };
}

export const userToken = (user: UserAccount, session: SessionRecord) =>
  signToken({
    userId: user.id,
    role: user.role,
    sessionVersion: user.sessionVersion ?? 0,
    sessionId: session._id,
    exp: accessExpiry(session),
  });

/** `session` is for the cookie. The route takes it out of the answer. */
export async function sessionFor(user: UserAccount, device: Device) {
  const { record, opened } = await openSession(
    { userId: user.id, audience: audienceOf(user.role), sessionVersion: user.sessionVersion ?? 0 },
    device,
  );
  return { session: opened, token: userToken(user, record), user: publicUser(user) };
}

type Registration = z.infer<typeof registerAccountSchema>;
export type NewAccount = Omit<Registration, 'password'> & { passwordHash: string; passwordSalt: string };

/** Refuses an address that is taken, and a doctor without a registration number. */
export async function checkNewAccount(input: Pick<Registration, 'email' | 'role' | 'registrationNumber'>) {
  const email = input.email.toLowerCase();
  const store = await load({ users: { where: { emailLookup: emailLookup(email) } } }, [
    'patientProfiles',
    'auditLogs',
  ]);
  if (store.users.length > 0 || isOfficialAdminEmail(email)) {
    throw new HttpError(409, 'An account with this email already exists.');
  }
  if (input.role === 'doctor' && !input.registrationNumber) {
    throw new HttpError(400, 'Please enter your medical council registration number.');
  }
  return store;
}

/** For a server without an email service. The address stays marked as not verified. */
export async function registerAccount({ password, ...details }: Registration, device: Device) {
  await checkNewAccount(details);
  const { hash, salt } = await hashPassword(password);
  return createAccount({ ...details, passwordHash: hash, passwordSalt: salt }, device);
}

/** `emailVerifiedAt` is given only after a code sent to the address was checked. */
export async function createAccount(input: NewAccount, device: Device, emailVerifiedAt?: string) {
  const email = input.email.toLowerCase();
  const store = await checkNewAccount(input);
  const isDoctor = input.role === 'doctor';
  const user: UserAccount = {
    id: makeId(isDoctor ? 'doc' : 'pat'),
    email,
    name: input.name.trim(),
    role: isDoctor ? 'doctor' : 'user', // Written out, so that registering can never give another role
    accountStatus: 'active',
    passwordHash: input.passwordHash,
    passwordSalt: input.passwordSalt,
    createdAt: new Date().toISOString(),
    ...(emailVerifiedAt ? { emailVerifiedAt } : {}),
    // Doctors can sign in straight away but see nothing until an admin approves them
    ...(isDoctor ? { doctorStatus: 'pending' as const, registrationNumber: input.registrationNumber, specialization: input.specialization || undefined } : {}),
  };
  store.users.push(user);
  if (!isDoctor) store.patientProfiles[user.id] = { ...defaultProfile(user.id), fullName: user.name };
  addAuditLog(store, user.role, user.name, 'REGISTER', user.id, `Created ${user.role} account`);
  await store.save();
  return sessionFor(user, device);
}

export async function signIn(input: z.infer<typeof signInSchema>, device: Device) {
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
  if (twoFactorOn(user)) {
    if (!input.code) return { twoFactorRequired: true as const };
    if (!useCode(user, input.code)) {
      addAuditLog(store, user.role, user.name, 'LOGIN_FAILED', user.id, 'Wrong two-step code', { outcome: 'refused' });
      await store.save();
      throw new HttpError(401, 'That code is not correct.');
    }
  }
  if (needsNewHash(user.passwordHash)) {
    const { hash, salt } = await hashPassword(input.password);
    Object.assign(user, { passwordHash: hash, passwordSalt: salt });
  }
  addAuditLog(store, user.role, user.name, 'LOGIN', user.id, 'User signed in', { actorId: user.id });
  await store.save();
  return sessionFor(user, device);
}

/** The link is built from APP_URL only. A request's own host name could be chosen by an attacker. */
export async function checkRecoveryAvailable(): Promise<void> {
  const notSetUp = 'Password recovery by email is not set up on the server yet.';
  if (!process.env.APP_URL?.trim()) throw new HttpError(503, notSetUp);
  await checkEmailAvailable(notSetUp);
}

/** Runs after the answer has been sent, so neither its result nor its timing shows who has an account. */
export async function sendResetLink(email: string): Promise<void> {
  const store = await load({ users: { where: { emailLookup: emailLookup(email) } } }, ['auditLogs']);
  const user = store.users[0];
  if (!user || user.accountStatus === 'disabled') return;
  // One email a minute. Nobody is told, because the answer must not show that the account exists
  if (user.resetSentAt && Date.parse(user.resetSentAt) > Date.now() - COOLDOWN_MS) return;
  user.resetSentAt = new Date().toISOString();
  const token = signResetToken(user.id, user.sessionVersion ?? 0);
  // After "#", so that the token is never sent to a server or written to a log
  const link = `${new URL(process.env.APP_URL!.trim()).origin}/#reset=${token}`;
  addAuditLog(store, user.role, user.name, 'PASSWORD_RESET_REQUESTED', user.id, 'Sent a reset link');
  await store.save();
  if ((await sendEmail(user.email, resetEmail(link, RESET_MS), `[Svayu dev reset link] ${link}`)) === 'failed') {
    delete user.resetSentAt; // It never went out, so asking again need not wait
    await store.save();
  }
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
  delete user.resetSentAt;
  addAuditLog(store, user.role, user.name, 'PASSWORD_RESET', user.id, 'Password changed, all sessions ended', {
    actorId: user.id,
  });
  await store.save();
  await forgetSessions(user.id);
  return { ok: true };
}
