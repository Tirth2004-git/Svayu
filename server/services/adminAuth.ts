import { z } from 'zod';
import { load } from '../repositories/records.ts';
import { claimAdminCredential, findAdminCredential } from '../repositories/settings.ts';
import { HttpError } from '../utils/http.ts';
import type { claimAdminSchema, signInAdminSchema } from '../validators/auth.ts';
import { addAuditLog } from './audit.ts';
import { hashPassword, sameSecret, signBody, signToken, verifyPassword, verifyToken } from './auth.ts';
import { sessionEnded } from './sessions.ts';
import { testAdminMark, testAdminPasswordMatches } from './testAdmin.ts';

const envPasscode = () => process.env.ADMIN_PASSCODE?.trim() || '';
/** In production the first visitor must not be able to make themselves admin. */
const canClaim = () => process.env.NODE_ENV !== 'production';

const ADMIN = { userId: 'admin-root', name: 'Svayu Admin', email: 'admin@svayu.local', role: 'admin' as const };

/** Differs for each passcode, so changing the passcode ends every admin session. */
async function passcodeMark(): Promise<string | null> {
  const secret = envPasscode() || (await findAdminCredential())?.hash;
  return secret ? signBody(`admin-passcode:${secret}`) : null;
}

export async function isAdminSession(token: string): Promise<boolean> {
  const claims = verifyToken(token);
  if (claims?.role !== 'admin' || !claims.passcodeMark) return false;
  const [mark, ended] = await Promise.all([passcodeMark(), sessionEnded(token)]);
  return !ended && (mark === claims.passcodeMark || testAdminMark() === claims.passcodeMark);
}

const adminSession = async (mark?: string | null) => ({
  token: signToken({
    userId: ADMIN.userId,
    role: 'admin',
    sessionVersion: 0,
    passcodeMark: mark ?? (await passcodeMark()) ?? undefined,
  }),
  user: { id: ADMIN.userId, name: ADMIN.name, email: ADMIN.email, role: ADMIN.role },
});

async function auditAdmin(action: string, target: string, detail: string, outcome?: 'refused') {
  const store = await load({}, ['auditLogs']);
  addAuditLog(store, 'admin', 'Admin', action, target, detail, outcome && { outcome });
  await store.save();
}

export async function adminStatus() {
  const envPasscodeConfigured = Boolean(envPasscode());
  return {
    envPasscodeConfigured,
    claimed: envPasscodeConfigured || !canClaim() || Boolean(await findAdminCredential()),
  };
}

export async function claimAdmin(input: z.infer<typeof claimAdminSchema>) {
  if (envPasscode()) {
    throw new HttpError(403, 'Admin passcode is already managed via environment secrets.');
  }
  if (!canClaim()) {
    throw new HttpError(403, 'Set ADMIN_PASSCODE on the server to use the admin panel.');
  }
  const { hash, salt } = await hashPassword(input.passcode);
  if (!(await claimAdminCredential({ hash, salt, claimedAt: new Date().toISOString() }))) {
    throw new HttpError(409, 'Admin access has already been claimed. Please sign in.');
  }
  await auditAdmin('ADMIN_CLAIMED', 'system', 'First-run admin credential configured');
  return adminSession();
}

/** Temporary, see testAdmin.ts. Check testAdminAvailable() first. */
export async function signInTestAdmin(email: string, password: string) {
  if (!(await testAdminPasswordMatches(password))) {
    await auditAdmin('ADMIN_LOGIN_FAILED', 'console', 'Wrong test admin password', 'refused');
    throw new HttpError(401, 'Invalid email or password.');
  }
  await auditAdmin('ADMIN_LOGIN', 'console', 'Test admin signed in');
  const { token, user } = await adminSession(testAdminMark());
  return { token, user: { ...user, email: email.toLowerCase() } };
}

export async function signInAdmin(input: z.infer<typeof signInAdminSchema>) {
  const credential = envPasscode() ? null : await findAdminCredential();
  const ok = envPasscode()
    ? sameSecret(input.passcode, envPasscode())
    : Boolean(credential && (await verifyPassword(input.passcode, credential.hash, credential.salt)));
  if (!ok) {
    await auditAdmin('ADMIN_LOGIN_FAILED', 'console', 'Wrong passcode', 'refused');
    throw new HttpError(401, 'Incorrect admin passcode.');
  }
  await auditAdmin('ADMIN_LOGIN', 'console', 'Verified admin access');
  return adminSession();
}
