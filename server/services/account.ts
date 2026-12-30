import { z } from 'zod';
import { load } from '../repositories/records.ts';
import { HttpError } from '../utils/http.ts';
import type { changePasswordSchema, confirmIdentitySchema } from '../validators/account.ts';
import { addAuditLog } from './audit.ts';
import { hashPassword, passwordMatches } from './auth.ts';
import { sessionFor } from './accounts.ts';
import { type Device, forgetSessions } from './sessions.ts';
import { matchingStep, newRecoveryCodes, newSecret, twoFactorOn, useCode } from './twoFactor.ts';

type Proof = z.infer<typeof confirmIdentitySchema>;

/**
 * Loads the account after checking the password, and the code when two-step sign-in is on.
 * Answers 403 and not 401, because the session itself is fine.
 */
export async function confirmIdentity(userId: string, { password, code }: Proof) {
  const store = await load({ users: { where: { _id: userId } } }, ['auditLogs'], userId);
  const [user] = store.users;
  const refuse = async (why: string, message: string, details = {}): Promise<never> => {
    addAuditLog(store, user.role, user.name, 'IDENTITY_CHECK_FAILED', user.id, why, { outcome: 'refused', actorId: user.id });
    await store.save();
    throw new HttpError(403, message, details);
  };
  if (!(await passwordMatches(user, password))) await refuse('Wrong password', 'That password is not correct.');
  if (twoFactorOn(user)) {
    if (!code) throw new HttpError(403, 'Please also enter the code from your authenticator app.', { codeNeeded: true });
    if (!useCode(user, code)) await refuse('Wrong code', 'That code is not correct.', { codeNeeded: true });
    await store.save(); // The code is used up, whatever happens next
  }
  return { store, user };
}

/** Ends every session, and opens a new one for the device that asked. */
export async function changePassword(userId: string, input: z.infer<typeof changePasswordSchema>, device: Device) {
  const { store, user } = await confirmIdentity(userId, { password: input.currentPassword, code: input.code });
  if (input.newPassword === input.currentPassword) throw new HttpError(400, 'Please choose a different password.');
  if (input.newPassword.toLowerCase() === user.email) {
    throw new HttpError(400, 'Your password must not be your email address.');
  }
  const { hash, salt } = await hashPassword(input.newPassword);
  Object.assign(user, { passwordHash: hash, passwordSalt: salt, sessionVersion: (user.sessionVersion ?? 0) + 1 });
  addAuditLog(store, user.role, user.name, 'PASSWORD_CHANGED', user.id, 'Password changed, other devices signed out', { actorId: user.id });
  await store.save();
  await forgetSessions(user.id);
  const { session, token } = await sessionFor(user, device);
  return { session, token };
}

export async function endAllSessions(userId: string) {
  const store = await load({ users: { where: { _id: userId } } }, ['auditLogs'], userId);
  const [user] = store.users;
  user.sessionVersion = (user.sessionVersion ?? 0) + 1;
  addAuditLog(store, user.role, user.name, 'ALL_SESSIONS_ENDED', user.id, 'Signed out from all devices', { actorId: user.id });
  await store.save();
  await forgetSessions(user.id);
}

// ---------- Two-step sign-in ----------
export async function twoFactorStatus(userId: string) {
  const [user] = (await load({ users: { where: { _id: userId } } })).users;
  return {
    enabled: twoFactorOn(user),
    enabledAt: user.twoFactor?.enabledAt ?? null,
    recoveryCodesLeft: twoFactorOn(user) ? user.twoFactor!.recoveryHashes.length : 0,
  };
}

/** Nothing changes at sign-in until a first code proves that the app was set up correctly. */
export async function startTwoFactor(userId: string, proof: Proof) {
  const { store, user } = await confirmIdentity(userId, proof);
  if (twoFactorOn(user)) throw new HttpError(409, 'Two-step sign-in is already on.');
  const secret = newSecret();
  user.twoFactor = { secret, recoveryHashes: [] };
  await store.save();
  const label = encodeURIComponent(`Svayu:${user.email}`);
  return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=Svayu` };
}

export async function finishTwoFactor(userId: string, code: string) {
  const store = await load({ users: { where: { _id: userId } } }, ['auditLogs'], userId);
  const [user] = store.users;
  if (!user.twoFactor || twoFactorOn(user)) throw new HttpError(409, 'Please start again.');
  const step = matchingStep(user.twoFactor.secret, code);
  if (step === null) throw new HttpError(403, 'That code is not correct. Check the time on your phone and try again.');
  const { codes, hashes } = newRecoveryCodes();
  user.twoFactor = { ...user.twoFactor, enabledAt: new Date().toISOString(), lastStep: step, recoveryHashes: hashes };
  addAuditLog(store, user.role, user.name, 'TWO_FACTOR_ON', user.id, 'Two-step sign-in switched on', { actorId: user.id });
  await store.save();
  return { recoveryCodes: codes };
}

export async function stopTwoFactor(userId: string, proof: Proof) {
  const { store, user } = await confirmIdentity(userId, proof);
  delete user.twoFactor;
  addAuditLog(store, user.role, user.name, 'TWO_FACTOR_OFF', user.id, 'Two-step sign-in switched off', { actorId: user.id });
  await store.save();
  return { ok: true };
}
