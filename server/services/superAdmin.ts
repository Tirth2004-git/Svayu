/**
 * Sets up the one Super Admin account, when the server starts with SVAYU_BOOTSTRAP_ADMIN_ENABLED=true.
 * It works once. Afterwards the saved role decides, and the settings are ignored.
 */
import { Setting } from '../models/index.ts';
import { ConflictError, countRecords, emailLookup, load } from '../repositories/records.ts';
import type { UserAccount } from '../types.ts';
import { makeId } from '../utils/ids.ts';
import { logger } from '../utils/logger.ts';
import { newPassword } from '../validators/auth.ts';
import { addAuditLog } from './audit.ts';
import { hashPassword, passwordMatches } from './auth.ts';
import { isOfficialAdminEmail, OFFICIAL_ADMIN_EMAIL } from './roles.ts';
import { forgetSessions } from './sessions.ts';

const DONE_ID = 'super-admin-bootstrap';
const setting = (name: string) => process.env[`SVAYU_BOOTSTRAP_ADMIN_${name}`]?.trim() ?? '';

type Outcome = { result: 'created' | 'promoted' | 'already_done' } | { result: 'refused'; reason: string };
const refused = (reason: string): Outcome => ({ result: 'refused', reason });

const superAdminExists = async () => (await countRecords('users', { role: 'super_admin' })) > 0;

async function establish(password: string): Promise<Outcome> {
  if ((await superAdminExists()) || (await Setting.collection.findOne({ _id: DONE_ID as never }))) {
    return { result: 'already_done' };
  }
  if (!isOfficialAdminEmail(setting('EMAIL'))) return refused(`SVAYU_BOOTSTRAP_ADMIN_EMAIL must be ${OFFICIAL_ADMIN_EMAIL}.`);
  if (!password) return refused('SVAYU_BOOTSTRAP_ADMIN_PASSWORD is not set.');

  const store = await load({ users: { where: { emailLookup: emailLookup(OFFICIAL_ADMIN_EMAIL) } } }, ['auditLogs']);
  let [user] = store.users;
  const existed = Boolean(user);
  if (user) {
    // Knowing its password proves whose account it is. It is never overwritten
    if (user.accountStatus === 'disabled') return refused('The account with the official address is disabled.');
    if (!(await passwordMatches(user, password))) {
      return refused(
        'An account with the official address exists and has another password. Set SVAYU_BOOTSTRAP_ADMIN_PASSWORD to its current password, or choose a new one with "Forgot your password?" first.',
      );
    }
    Object.assign(user, { role: 'super_admin', sessionVersion: (user.sessionVersion ?? 0) + 1 });
  } else {
    const checked = newPassword.safeParse(password);
    if (!checked.success) return refused(`SVAYU_BOOTSTRAP_ADMIN_PASSWORD: ${checked.error.issues[0].message}`);
    const { hash, salt } = await hashPassword(password);
    user = {
      id: makeId('adm'),
      email: OFFICIAL_ADMIN_EMAIL,
      name: 'Svayu Admin',
      role: 'super_admin',
      accountStatus: 'active',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
    } satisfies UserAccount;
    store.users.push(user);
  }
  const detail = existed ? 'Existing account became the Super Admin' : 'Super Admin account created';
  addAuditLog(store, 'super_admin', user.name, 'SUPER_ADMIN_BOOTSTRAP', user.id, detail, { actorId: user.id });
  try {
    await store.save();
  } catch (err) {
    // Another server was a moment earlier. An index allows only one Super Admin
    if (err instanceof ConflictError && (await superAdminExists())) return { result: 'already_done' };
    throw err;
  }
  await forgetSessions(user.id); // Any session from before had normal access
  await Setting.collection.updateOne({ _id: DONE_ID as never }, { $setOnInsert: { value: new Date().toISOString() } }, { upsert: true });
  return { result: existed ? 'promoted' : 'created' };
}

/** A refusal is logged and changes nothing. The app still starts, because patients need it. */
export async function bootstrapSuperAdmin(): Promise<void> {
  const enabled = setting('ENABLED').toLowerCase() === 'true';
  const password = process.env.SVAYU_BOOTSTRAP_ADMIN_PASSWORD ?? '';
  delete process.env.SVAYU_BOOTSTRAP_ADMIN_PASSWORD; // Not needed again while the server runs
  if (!enabled) {
    if (!(await superAdminExists())) {
      logger.warn('super_admin_missing', { note: 'Nobody can open the admin dashboard yet. See "Super Admin" in docs/AUTHENTICATION_SECURITY.md.' });
    }
    return;
  }
  const outcome = await establish(password);
  if (outcome.result === 'refused') return logger.error('super_admin_bootstrap_refused', { reason: outcome.reason });
  logger.warn('super_admin_bootstrap', {
    result: outcome.result,
    note: 'Now set SVAYU_BOOTSTRAP_ADMIN_ENABLED=false and remove SVAYU_BOOTSTRAP_ADMIN_PASSWORD.',
  });
}
