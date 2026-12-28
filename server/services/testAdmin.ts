/**
 * TEMPORARY: an admin who signs in with an email and password, for testing on this computer.
 * Set it up with "npm run admin:test". Remove it by deleting the two TEST_ADMIN_ lines from .env.
 */
import type { Request } from 'express';
import { hashPassword, signBody, verifyPassword } from './auth.ts';

function settings() {
  if (process.env.NODE_ENV === 'production') return null;
  const email = process.env.TEST_ADMIN_EMAIL?.trim().toLowerCase();
  const [, salt, hash] = /^([0-9a-f]{32})\.(v2:[0-9a-f]{128})$/.exec(process.env.TEST_ADMIN_PASSWORD_HASH?.trim() ?? '') ?? [];
  return email && salt ? { email, salt, hash } : null;
}

/** The password is weak, so it counts only for a browser on this computer, not for the network or through a proxy. */
export function testAdminAvailable(req: Request): boolean {
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
  return local && !req.headers['x-forwarded-for'] && settings() !== null;
}

export const isTestAdminEmail = (email: string) => settings()?.email === email.trim().toLowerCase();

export async function testAdminPasswordMatches(password: string): Promise<boolean> {
  const admin = settings();
  return admin !== null && (await verifyPassword(password, admin.hash, admin.salt));
}

/** Marks this admin's sessions. They end when the password changes or the test admin is switched off. */
export function testAdminMark(): string | null {
  const admin = settings();
  return admin && signBody(`test-admin:${admin.email}:${admin.hash}`);
}

export async function testAdminHash(password: string): Promise<string> {
  const { hash, salt } = await hashPassword(password);
  return `${salt}.${hash}`;
}
