/** What an account may do. The role saved in MongoDB decides, never anything the browser sends. */
import type { UserRole } from '../types.ts';
import type { Audience } from './sessionPolicy.ts';

/**
 * The only address that can be made the Super Admin, once, by superAdmin.ts. Nobody can register with it.
 * It opens nothing by itself: requests are checked against the account's saved role.
 */
export const OFFICIAL_ADMIN_EMAIL = 'svayuadmin2026@gmail.com';
export const isOfficialAdminEmail = (email: string) => email.trim().toLowerCase() === OFFICIAL_ADMIN_EMAIL;

/**
 * Reads a saved role. Accounts from before scripts/migrate-roles.ts say "patient", which is now "user".
 * Anything else that is not known, such as an old "admin", gives normal access only.
 */
export function currentRole(saved: unknown): UserRole {
  return saved === 'super_admin' || saved === 'doctor' ? saved : 'user';
}

const AUDIENCE = { user: 'patient', doctor: 'doctor', super_admin: 'admin' } as const;
/** The kind of session an account gets. It names the cookie and sets the time limits. */
export const audienceOf = (role: UserRole): Exclude<Audience, 'family'> => AUDIENCE[role];
