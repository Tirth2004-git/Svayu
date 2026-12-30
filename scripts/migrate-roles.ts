/**
 * Moves saved accounts to the roles "user", "doctor" and "super_admin". Run it by hand; the server never does.
 *
 *   npm run migrate:roles                        Only reads, and reports what would change
 *   npm run migrate:roles -- --apply             Backs up the accounts, changes the roles, then checks everything
 *   npm run migrate:roles -- --rollback <file>   Puts back the roles from a backup
 *
 * Only the field `role` changes. No account, password or health record is touched, and running it again changes nothing.
 * It never makes anyone Super Admin: that is done once by server/services/superAdmin.ts.
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { parseArgs } from 'util';
import mongoose, { mongo } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../server/database/connection.ts';
import { User } from '../server/models/index.ts';
import { decodeRecord, type Doc, emailLookup, inTransaction } from '../server/repositories/records.ts';
import { OFFICIAL_ADMIN_EMAIL } from '../server/services/roles.ts';
import { checkEncryptionKey } from '../server/services/startup.ts';

const BACKUP_DIR = path.resolve(process.cwd(), 'data', 'backups');
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const { EJSON } = mongo.BSON;

interface Change {
  id: string;
  from: string;
  to: 'user';
}

/** Ids and roles only, so that the report can be shared. The one address in it is the official one. */
interface Report {
  mode: 'dry run' | 'applied';
  at: string;
  database: string;
  officialAdministrator: { email: string; status: string; id?: string; role?: string };
  assignedUserRole: { alreadyUser: number; changed: Change[] };
  keptDoctorRole: string[];
  needManualVerification: Array<{ id: string; role: string; reason: string }>;
  /** Number of records in every collection. */
  recordsPreserved: Record<string, { before: number; after: number }>;
  oldAdminPasscodeStored: boolean;
  backup?: string;
}

const users = () => User.collection as unknown as mongo.Collection<Doc>;

async function countEverything(): Promise<Record<string, number>> {
  const db = mongoose.connection.db!;
  const names = (await db.listCollections().toArray()).map((c) => c.name).sort();
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await db.collection(n).countDocuments()] as const)));
}

function plan(docs: Doc[]) {
  const officialLookup = emailLookup(OFFICIAL_ADMIN_EMAIL);
  const official = docs.find((d) => d.emailLookup === officialLookup);
  const changed: Change[] = [];
  const keptDoctorRole: string[] = [];
  const needManualVerification: Report['needManualVerification'] = [];
  let alreadyUser = 0;
  for (const doc of docs) {
    const role = String(doc.role);
    const check = (reason: string) => needManualVerification.push({ id: doc._id, role, reason });
    let email = '';
    try {
      email = String(decodeRecord('users', doc).email ?? '');
    } catch {
      check('The account cannot be opened with this encryption key. Not changed.');
      continue;
    }
    if (!doc.emailLookup || doc.emailLookup !== emailLookup(email)) check('The email address and its search key do not match, so signing in may fail.');
    if (doc === official && role === 'super_admin') continue;
    if (role === 'user') alreadyUser += 1;
    else if (role === 'doctor') keptDoctorRole.push(doc._id);
    else if (['patient', 'admin', 'super_admin'].includes(role)) {
      changed.push({ id: doc._id, from: role, to: 'user' });
      if (role !== 'patient') check('Had administrator rights, which are removed. Check who this is.');
    } else check('Unknown role. Not changed; the app treats it as a normal user.');
  }
  let status = 'No account yet. Start the server once with the SVAYU_BOOTSTRAP_ADMIN_ settings.';
  if (official) {
    status = official.role === 'super_admin' ? 'Super Admin' : 'Account exists with normal access. The bootstrap can promote it.';
    if (official.role !== 'super_admin') {
      needManualVerification.push({ id: official._id, role: String(official.role), reason: 'Uses the official address. The bootstrap needs its current password.' });
    }
  }
  return {
    officialAdministrator: { email: OFFICIAL_ADMIN_EMAIL, status, ...(official ? { id: official._id, role: String(official.role) } : {}) },
    assignedUserRole: { alreadyUser, changed },
    keptDoctorRole,
    needManualVerification,
  };
}

/** Changes a role only while it is still what was read, all together or not at all where MongoDB allows it. */
async function setRoles(changes: Array<{ id: string; from: string; to: string }>): Promise<void> {
  if (changes.length === 0) return;
  await inTransaction(async (session) => {
    const { matchedCount } = await users().bulkWrite(
      changes.map(({ id, from, to }) => ({
        updateOne: { filter: { _id: id, role: from }, update: { $set: { role: to }, $inc: { rev: 1 } } },
      })),
      { session },
    );
    if (matchedCount !== changes.length) throw new Error('An account changed in the meantime. Please run this again.');
  });
}

function writeFile(name: string, content: string): string {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const file = path.join(BACKUP_DIR, name);
  fs.writeFileSync(file, content, { flag: 'wx', mode: 0o600 });
  return file;
}

const everythingButRole = (docs: Doc[]) => new Map(docs.map(({ role, rev, ...rest }) => [rest._id, EJSON.stringify(rest)]));

async function migrate(apply: boolean) {
  const [docs, before] = [await users().find().toArray(), await countEverything()];
  const planned = plan(docs);
  let backup: string | undefined;
  if (apply && planned.assignedUserRole.changed.length > 0) {
    // As saved: names, addresses and password hashes in it stay encrypted
    const content = EJSON.stringify(docs, { relaxed: false });
    backup = writeFile(`users-before-roles-${stamp()}.json`, content);
    if (fs.readFileSync(backup, 'utf8') !== content) throw new Error('The backup could not be read back. Nothing was changed.');
    await setRoles(planned.assignedUserRole.changed);
  }
  const after = await countEverything();
  if (backup) {
    const now = everythingButRole(await users().find({ _id: { $in: docs.map((d) => d._id) } }).toArray());
    // Somebody who used the app at this moment also changes their account, so this only warns
    const different = [...everythingButRole(docs)].filter(([id, json]) => now.get(id) !== json).map(([id]) => id);
    if (different.length > 0) console.warn(`Also changed by the app in the meantime: ${different.join(', ')}`);
  }
  const report: Report = {
    mode: apply ? 'applied' : 'dry run',
    at: new Date().toISOString(),
    database: mongoose.connection.db!.databaseName,
    ...planned,
    recordsPreserved: Object.fromEntries(Object.keys(before).map((n) => [n, { before: before[n], after: after[n] ?? 0 }])),
    oldAdminPasscodeStored: (await mongoose.connection.db!.collection('settings').countDocuments({ _id: 'admin-credential' as never })) > 0,
    backup,
  };
  const { changed, alreadyUser } = report.assignedUserRole;
  console.log(
    [
      apply ? 'Roles migrated.' : 'DRY RUN: nothing was written.',
      `Official administrator: ${report.officialAdministrator.email}: ${report.officialAdministrator.status}`,
      `Normal user role: ${alreadyUser} already, ${changed.length} ${apply ? 'changed' : 'would change'}`,
      ...changed.map((c) => `  ${c.id}: ${c.from} -> ${c.to}`),
      `Doctor role kept (needed for sharing records with doctors): ${report.keptDoctorRole.length}`,
      `Need manual verification: ${report.needManualVerification.length}`,
      ...report.needManualVerification.map((c) => `  ${c.id} (${c.role}): ${c.reason}`),
      `Records before and after: ${Object.values(before).reduce((a, b) => a + b, 0)} and ${Object.values(after).reduce((a, b) => a + b, 0)}`,
      ...(report.oldAdminPasscodeStored ? ['An old admin passcode is stored in "settings". It opens nothing any more.'] : []),
    ].join('\n'),
  );
  if (apply) {
    if (backup) console.log(`Backup: ${backup}`);
    console.log(`Report: ${writeFile(`role-migration-report-${stamp()}.json`, JSON.stringify(report, null, 2))}`);
  }
}

async function rollback(file: string) {
  const saved = EJSON.parse(fs.readFileSync(file, 'utf8')) as Doc[];
  const now = new Map((await users().find({}, { projection: { role: 1 } }).toArray()).map((d) => [d._id, String(d.role)]));
  const changes = saved
    .filter((d) => now.has(d._id) && now.get(d._id) !== d.role)
    // Whoever became Super Admin since then stays it, and nobody becomes it from a file
    .filter((d) => now.get(d._id) !== 'super_admin' && d.role !== 'super_admin')
    .map((d) => ({ id: d._id, from: now.get(d._id)!, to: String(d.role) }));
  await setRoles(changes);
  console.log(`Roles put back: ${changes.length}`);
}

async function main() {
  const { values } = parseArgs({ options: { apply: { type: 'boolean' }, rollback: { type: 'string' } } });
  if (values.apply && values.rollback) throw new Error('Use either --apply or --rollback.');
  if (!process.env.MONGO_URL?.trim() || !process.env.HEALTH_DATA_ENCRYPTION_KEY?.trim()) {
    throw new Error('MONGO_URL and HEALTH_DATA_ENCRYPTION_KEY must be set.');
  }
  await connectDatabase(process.env.MONGO_URL.trim());
  await checkEncryptionKey({ readOnly: true });
  if (values.rollback) await rollback(values.rollback);
  else await migrate(values.apply === true);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : 'The migration failed.');
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
