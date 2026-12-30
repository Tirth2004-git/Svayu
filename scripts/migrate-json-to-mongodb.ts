/**
 * Copies data/clinexa-store.json into MongoDB. Run it by hand; the server never does.
 *
 *   npm run migrate:mongodb -- --dry-run     Check everything and write nothing
 *   npm run migrate:mongodb                  Back up the file, copy the records, then verify them
 *
 * The JSON file is only ever read. A record that is already in MongoDB and has been changed there is
 * kept as it is, so the command can be repeated safely.
 */
import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { parseArgs } from 'util';
import mongoose from 'mongoose';
import { checkEnvironment } from '../server/config.ts';
import { connectDatabase, disconnectDatabase } from '../server/database/connection.ts';
import { ensureIndexes } from '../server/database/indexes.ts';
import { MigratedRecord } from '../server/models/index.ts';
import { openFields, openStore, sealFields } from '../server/encryption.ts';
import {
  decodeRecord,
  type Doc,
  emailLookup,
  findRecords,
  newDocument,
  recordId,
  type RecordKey,
  RECORDS,
  type Row,
  validateRecord,
} from '../server/repositories/records.ts';
import { claimAdminCredential, findAdminCredential } from '../server/repositories/settings.ts';
import { checkEncryptionKey } from '../server/services/startup.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const NO_ACCOUNT_ID = 'patient-primary'; // Where the app kept records before sign-in was required
/** The old app always created these, even when nobody used it without an account. */
const DEFAULT_LISTS = new Set(['patientProfiles', 'dietReminders', 'waterConfigs', 'notificationPrefs']);
const BATCH = 500;
const BACKUP_LABEL = 'svayu-json-backup';

const OUTCOMES = [
  'moved',
  'updated',
  'alreadyThere',
  'keptMongoVersion',
  'deletedInApp',
  'duplicate',
  'failed',
] as const;
type Outcome = (typeof OUTCOMES)[number];

interface ListReport extends Record<Outcome, number> {
  inFile: number;
  verified: number;
  withoutAccount: number;
}

interface Report {
  dryRun: boolean;
  startedAt: string;
  file: string;
  fingerprint: string;
  backup?: string;
  lists: Record<string, ListReport>;
  /** Records that were not copied, and why. Holds ids and field names, never health data. */
  problems: Array<{ list: string; id: string; outcome: Outcome; reason: string }>;
  /** Fields this version of the app does not have. They stay in the JSON file and its backup. */
  fieldsNotCopied: Record<string, number>;
  listsNotCopied: Record<string, number>;
  /** Links to records that are not in the file, for example a dose of a medicine deleted since. */
  brokenLinks: Record<string, number>;
  adminPasscode: 'not in file' | 'moved' | 'already set in MongoDB' | 'would move';
  assigned?: Record<string, number>;
  verification?: Verification;
}

/** What was found by reading everything back from MongoDB once all lists were copied. */
interface Verification {
  passed: boolean;
  sourceRecords: number;
  importedRecords: number;
  duplicateRecords: number;
  failedRecords: number;
  /** Deleted in the app since an earlier run, so left out on purpose. */
  deletedInApp: number;
  linksInFile: number;
  linksInMongo: number;
  checks: Record<string, boolean>;
}

/** What happened to each record, by list and id. */
type Outcomes = Map<RecordKey, Map<string, Outcome>>;

/** The same text for the same content, whatever order the fields are in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

// ---------- Reading the file ----------
function readRows(key: RecordKey, value: unknown): Row[] {
  // The file calls normal accounts "patient". It can never bring an administrator
  if (key === 'users' && Array.isArray(value)) {
    return value.map((u) => (['patient', 'admin', 'super_admin'].includes(u?.role) ? { ...u, role: 'user' } : u));
  }
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  const idField = key === 'patientProfiles' ? 'id' : 'patientId';
  return Object.entries(value).map(([id, row]) => ({ ...(row as Row), [idField]: id }));
}

/** Leaves out fields the schema does not know, and counts them for the report. */
function knownFields(key: RecordKey, row: Row, report: Report): Row {
  const { schema } = RECORDS[key].model;
  const copy: Row = {};
  for (const [name, value] of Object.entries(row)) {
    if (value === undefined) continue;
    if (schema.pathType(name) !== 'adhocOrUndefined') copy[name] = value;
    else {
      const label = `${key}.${name}`;
      report.fieldsNotCopied[label] = (report.fieldsNotCopied[label] ?? 0) + 1;
    }
  }
  return copy;
}

/** Field names and the kind of problem only: the full message can quote a patient's data. */
function describeInvalid(err: unknown): string {
  const errors = (err as { errors?: Record<string, { kind?: string; name?: string }> }).errors;
  if (errors)
    return `invalid: ${Object.entries(errors)
      .map(([field, e]) => `${field} (${e.kind ?? e.name})`)
      .join(', ')}`;
  const field = (err as { path?: string }).path;
  return field ? `invalid: ${field}` : 'invalid record';
}

// ---------- Values that may be used only once ----------
interface UniqueRule {
  fields: string[];
  applies: (doc: Row) => boolean;
}

function uniqueRules(key: RecordKey): UniqueRule[] {
  return RECORDS[key].model.schema
    .indexes()
    .filter(([, options]) => options?.unique)
    .map(([spec, options]) => ({
      fields: Object.keys(spec),
      applies: (doc) =>
        Object.entries((options?.partialFilterExpression ?? {}) as Row).every(([field, rule]) =>
          rule?.$gte === '' ? typeof doc[field] === 'string' : doc[field] === rule,
        ),
    }));
}

const uniqueValue = (rule: UniqueRule, doc: Row) => JSON.stringify(rule.fields.map((f) => doc[f] ?? null));

// ---------- Copying one list ----------
async function copyList(
  key: RecordKey,
  rows: Row[],
  report: Report,
  accounts: Set<string>,
  outcomes: Outcomes,
  dryRun: boolean,
) {
  const mine = new Map<string, Outcome>();
  outcomes.set(key, mine);
  const { model, order, owner } = RECORDS[key];
  const list: ListReport = {
    inFile: rows.length,
    ...(Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>),
    verified: 0,
    withoutAccount: 0,
  };
  report.lists[key] = list;
  const count = (outcome: Outcome, id?: string, reason?: string) => {
    list[outcome] += 1;
    // A second copy of an id does not change what happened to the first
    if (id && !mine.has(id)) mine.set(id, outcome);
    // Its owner's records are then reported as belonging to no account
    if (key === 'users' && outcome === 'failed' && id) accounts.delete(id);
    if (reason) report.problems.push({ list: key, id: id ?? '(no id)', outcome, reason });
  };

  const rules = uniqueRules(key);
  const seenRows = new Map<string, string>();
  const seenValues = rules.map(() => new Map<string, string>());
  const candidates: Array<{ row: Row; doc: Doc }> = [];

  for (const [index, original] of rows.entries()) {
    if (!original || typeof original !== 'object') {
      count('failed', undefined, `item ${index + 1} is not a record`);
      continue;
    }
    const id = recordId(key, original);
    if (typeof id !== 'string' || !id || id.includes('undefined')) {
      count('failed', undefined, `item ${index + 1} has no id`);
      continue;
    }
    const content = canonical(original);
    if (seenRows.has(id)) {
      if (seenRows.get(id) === content) count('duplicate', id, 'the same record appears twice');
      else count('failed', id, 'two different records have this id; the first was copied');
      continue;
    }
    seenRows.set(id, content);
    const row = knownFields(key, original, report);
    try {
      await validateRecord(key, row);
    } catch (err) {
      count('failed', id, describeInvalid(err));
      continue;
    }
    const seq = order === 'newest_first' ? rows.length - index : index + 1;
    const doc = { ...newDocument(key, row, seq, Date.now()), migratedFrom: report.fingerprint };
    const clash = rules.findIndex((rule, i) => rule.applies(doc) && seenValues[i].has(uniqueValue(rule, doc)));
    if (clash >= 0) {
      const other = seenValues[clash].get(uniqueValue(rules[clash], doc));
      count('duplicate', id, `${other} is a newer record for the same ${rules[clash].fields.join(' + ')}`);
      continue;
    }
    rules.forEach((rule, i) => rule.applies(doc) && seenValues[i].set(uniqueValue(rule, doc), id));
    if (owner && row[owner] && !accounts.has(row[owner])) list.withoutAccount += 1;
    candidates.push({ row, doc });
  }

  for (let i = 0; i < candidates.length; i += BATCH) {
    const batch = candidates.slice(i, i + BATCH);
    const ids = batch.map(({ doc }) => doc._id);
    const ledgerId = (id: string) => `${model.collection.name}/${id}`;
    const [existingDocs, ledger] = await Promise.all([
      model.collection.find({ _id: { $in: ids as never[] } }).toArray(),
      MigratedRecord.collection.find({ _id: { $in: ids.map(ledgerId) as never[] } }).toArray(),
    ]);
    const existing = new Map(existingDocs.map((d) => [String(d._id), d as unknown as Doc]));
    const copiedBefore = new Set(ledger.map((d) => String(d._id)));
    const writes: Array<{ row: Row; doc: Doc }> = [];
    const present: string[] = [];

    for (const item of batch) {
      const { row, doc } = item;
      const current = existing.get(doc._id);
      if (!current) {
        if (copiedBefore.has(ledgerId(doc._id))) {
          count('deletedInApp', doc._id);
          continue;
        }
        const clash = await findClash(key, rules, doc);
        if (clash) {
          count(key === 'users' ? 'failed' : 'duplicate', doc._id, clash);
          continue;
        }
        count('moved', doc._id);
        writes.push(item);
      } else if (canonical(decodeRecord(key, current)) === canonical(row)) {
        count('alreadyThere', doc._id);
        present.push(doc._id);
      } else if (current.rev === 1 && current.migratedFrom) {
        // Untouched since the server filled its public lists, or since an earlier copy of this file
        count('updated', doc._id);
        writes.push(item);
      } else {
        count('keptMongoVersion', doc._id);
        present.push(doc._id);
      }
    }
    if (dryRun) continue;

    if (writes.length > 0) {
      await model.collection.bulkWrite(
        writes.map(({ doc }) => {
          const { _id, ...fields } = doc;
          return existing.has(_id)
            ? { replaceOne: { filter: { _id: _id as never, rev: 1 }, replacement: fields } }
            : { updateOne: { filter: { _id: _id as never }, update: { $setOnInsert: fields }, upsert: true } };
        }),
        { ordered: false },
      );
    }
    const copied = [...writes.map(({ doc }) => doc._id), ...present];
    if (copied.length > 0) {
      await MigratedRecord.collection.bulkWrite(
        copied.map((id) => ({
          updateOne: {
            filter: { _id: ledgerId(id) as never },
            update: { $setOnInsert: { savedAt: new Date() } },
            upsert: true,
          },
        })),
        { ordered: false },
      );
    }

    // Read back from MongoDB, decrypted, and compared with the file
    const saved = new Map(
      (await model.collection.find({ _id: { $in: copied as never[] } }).toArray()).map((d) => [
        String(d._id),
        d as unknown as Doc,
      ]),
    );
    for (const { row, doc } of writes) {
      const stored = saved.get(doc._id);
      if (stored && canonical(decodeRecord(key, stored)) === canonical(row)) list.verified += 1;
      else
        report.problems.push({
          list: key,
          id: doc._id,
          outcome: 'failed',
          reason: 'not found in MongoDB after copying',
        });
    }
    list.verified += present.filter((id) => saved.has(id)).length;
  }
}

/** Another record in MongoDB already uses a value that must be unique, such as an email address. */
async function findClash(key: RecordKey, rules: UniqueRule[], doc: Doc): Promise<string | null> {
  for (const rule of rules) {
    if (!rule.applies(doc)) continue;
    const where = Object.fromEntries(rule.fields.map((f) => [f, doc[f] ?? null]));
    const other = await RECORDS[key].model.collection.findOne(
      { ...where, _id: { $ne: doc._id as never } },
      { projection: { _id: 1 } },
    );
    if (!other) continue;
    return key === 'users'
      ? `MongoDB already has a different account (${other._id}) with this email address`
      : `MongoDB already has ${other._id} for the same ${rule.fields.join(' + ')}`;
  }
  return null;
}

function countBrokenLinks(data: Map<RecordKey, Row[]>, report: Report) {
  const ids = new Map<string, Set<string>>();
  for (const [key, rows] of data) ids.set(RECORDS[key].model.modelName, new Set(rows.map((r) => recordId(key, r))));
  for (const [key, rows] of data) {
    for (const [field, type] of Object.entries(RECORDS[key].model.schema.paths)) {
      const target = (type.options as { ref?: string }).ref;
      if (!target || target === 'Patient' || field === 'id') continue; // Owners are counted as withoutAccount
      const broken = rows.filter((r) => r?.[field] && !ids.get(target)?.has(r[field])).length;
      if (broken > 0) report.brokenLinks[`${key}.${field}`] = broken;
    }
  }
}

// ---------- Verification ----------
const IN_MONGO = new Set<Outcome>(['moved', 'updated', 'alreadyThere', 'keptMongoVersion']);

/** The fields of a list that point to other records, and the lists they may point to. */
function linkFields(key: RecordKey): Array<[field: string, targets: RecordKey[]]> {
  const { schema } = RECORDS[key].model;
  return Object.entries(schema.paths).flatMap(([field, type]) => {
    const ref = (type.options as { ref?: string }).ref;
    if (!ref) return [];
    const targets = (Object.keys(RECORDS) as RecordKey[]).filter((k) => RECORDS[k].model.modelName === ref);
    // A patient's own id is also their account's id, and an account may have no profile yet
    if (ref === 'Patient') targets.push('users');
    return [[field, targets] as [string, RecordKey[]]];
  });
}

/**
 * Reads every copied record back from MongoDB: is it there, does it open, does it still match its schema,
 * and does each link that worked in the file still work?
 */
async function verify(data: Map<RecordKey, Row[]>, report: Report, outcomes: Outcomes, fileUnchanged: boolean) {
  const inFile = new Map<RecordKey, Set<string>>();
  const inMongo = new Map<RecordKey, Map<string, Row>>();
  let missing = 0;
  let unreadable = 0;
  const problem = (key: RecordKey, id: string, reason: string) =>
    report.problems.push({ list: key, id, outcome: 'failed', reason });

  for (const [key, rows] of data) {
    inFile.set(key, new Set(rows.filter((r) => r && typeof r === 'object').map((r) => recordId(key, r))));
    const expected = [...outcomes.get(key)!].filter(([, o]) => IN_MONGO.has(o)).map(([id]) => id);
    const found = new Map<string, Row>();
    for (let i = 0; i < expected.length; i += BATCH) {
      const ids = expected.slice(i, i + BATCH);
      const docs = await RECORDS[key].model.collection.find({ _id: { $in: ids as never[] } }).toArray();
      for (const doc of docs) {
        try {
          const row = decodeRecord(key, doc as unknown as Doc);
          await validateRecord(key, row);
          found.set(String(doc._id), row);
        } catch {
          unreadable += 1;
          problem(key, String(doc._id), 'saved in MongoDB, but cannot be opened or does not match its schema');
        }
      }
      const present = new Set(docs.map((d) => String(d._id)));
      for (const id of ids) {
        if (present.has(id)) continue;
        missing += 1;
        problem(key, id, 'missing from MongoDB after copying');
      }
    }
    inMongo.set(key, found);
  }

  let linksInFile = 0;
  let linksInMongo = 0;
  let lostLinks = 0;
  for (const [key, rows] of data) {
    for (const [field, targets] of linkFields(key)) {
      for (const row of rows) {
        const target = row?.[field];
        const saved = row && inMongo.get(key)!.get(recordId(key, row));
        const worked = target && targets.some((t) => inFile.get(t)?.has(target));
        if (!saved || !worked || field === 'id') continue;
        linksInFile += 1;
        const now = saved[field];
        if (now && targets.some((t) => inMongo.get(t)?.has(now))) {
          linksInMongo += 1;
          continue;
        }
        // Changed or deleted by people using the app since an earlier run: expected, not lost
        const since = targets.some((t) => outcomes.get(t)?.get(target) === 'deletedInApp');
        if (since || outcomes.get(key)!.get(recordId(key, row)) === 'keptMongoVersion') {
          linksInMongo += 1;
          continue;
        }
        lostLinks += 1;
        problem(key, recordId(key, row), `its link "${field}" points to a record that was not copied`);
      }
    }
  }

  const lists = Object.values(report.lists);
  const total = (pick: (l: ListReport) => number) => lists.reduce((sum, l) => sum + pick(l), 0);
  const imported = (l: ListReport) => l.moved + l.updated + l.alreadyThere + l.keptMongoVersion;
  const checks = {
    'every record in the file is accounted for': lists.every(
      (l) => l.inFile === imported(l) + l.duplicate + l.failed + l.deletedInApp,
    ),
    'no record failed': total((l) => l.failed) === 0,
    'every copied record is in MongoDB': missing === 0,
    'every copied record has the same content as in the file': lists.every((l) => l.verified === imported(l)),
    'every copied record opens and matches its schema': unreadable === 0,
    'every link between records still works': lostLinks === 0,
    'the JSON file is unchanged': fileUnchanged,
  };
  report.verification = {
    passed: Object.values(checks).every(Boolean),
    sourceRecords: total((l) => l.inFile),
    importedRecords: total(imported),
    duplicateRecords: total((l) => l.duplicate),
    failedRecords: total((l) => l.failed),
    deletedInApp: total((l) => l.deletedInApp),
    linksInFile,
    linksInMongo,
    checks,
  };
}

// ---------- Backup ----------
/** An encrypted copy of the file, read back and compared before anything is written to MongoDB. */
function backUp(bytes: Buffer): string {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const file = path.join(BACKUP_DIR, `clinexa-store-${new Date().toISOString().replace(/[:.]/g, '-')}.backup`);
  fs.writeFileSync(file, sealFields({ data: bytes.toString('base64') }, BACKUP_LABEL), { flag: 'wx', mode: 0o600 });
  if (!openBackup(file).equals(bytes)) throw new Error('The backup could not be read back, so nothing was copied.');
  return file;
}

function openBackup(file: string): Buffer {
  return Buffer.from(String(openFields(fs.readFileSync(file, 'utf8'), BACKUP_LABEL).data), 'base64');
}

function restoreBackup(file: string, target: string | undefined) {
  if (!target) throw new Error('Add --to <path> to say where the restored JSON file should go.');
  fs.writeFileSync(target, openBackup(file), { flag: 'wx', mode: 0o600 }); // Never overwrites
  console.log(`Restored the backup to ${target}`);
}

// ---------- Records from before sign-in ----------
/** Gives the records kept without an account to one patient, who must already have an account. */
async function assignUnclaimed(email: string, report: Report, dryRun: boolean) {
  const [user] = await findRecords('users', { emailLookup: emailLookup(email), role: { $in: ['user', 'patient'] } });
  if (!user)
    throw new Error(
      'No patient account uses the email given in --assign-unclaimed-to. Create it first, then run this again.',
    );
  report.assigned = {};
  for (const [key, { model, byPatient, owner }] of Object.entries(RECORDS)) {
    if (byPatient || key === 'dietReminders') continue; // The patient keeps their own profile and settings
    const field = owner && owner !== 'id' ? owner : model.schema.path('familyGroupId') ? 'familyGroupId' : null;
    if (!field) continue;
    const where = { [field]: NO_ACCOUNT_ID };
    const total = await model.collection.countDocuments(where);
    if (total === 0) continue;
    report.assigned[key] = total;
    if (!dryRun) await model.collection.updateMany(where, { $set: { [field]: user.id }, $inc: { rev: 1 } });
  }
}

// ---------- Output ----------
function printReport(report: Report) {
  const { lists, problems } = report;
  const verb = report.dryRun ? 'would move' : 'moved';
  console.log(`\n${report.dryRun ? 'DRY RUN: nothing was written.' : 'Copying finished.'}\n`);
  console.table(
    Object.fromEntries(
      Object.entries(lists)
        .filter(([, l]) => l.inFile > 0)
        .map(([name, l]) => [
          name,
          {
            'in file': l.inFile,
            [verb]: l.moved,
            [report.dryRun ? 'would update' : 'updated']: l.updated,
            'already there': l.alreadyThere,
            'kept MongoDB version': l.keptMongoVersion,
            'deleted in app': l.deletedInApp,
            duplicate: l.duplicate,
            failed: l.failed,
            ...(report.dryRun ? {} : { 'checked in MongoDB': l.verified }),
          },
        ]),
    ),
  );
  console.log(`Admin passcode: ${report.adminPasscode}`);
  const show = (title: string, entries: Record<string, number>) => {
    if (Object.keys(entries).length === 0) return;
    console.log(`\n${title}`);
    for (const [name, total] of Object.entries(entries)) console.log(`  ${name}: ${total}`);
  };
  show('Fields this version does not use (still in the JSON file and its backup):', report.fieldsNotCopied);
  show('Lists this version does not use (still in the JSON file and its backup):', report.listsNotCopied);
  show('Links to records that are no longer in the file (harmless):', report.brokenLinks);
  const unclaimed = Object.entries(lists).filter(([, l]) => l.withoutAccount > 0);
  if (unclaimed.every(([name]) => DEFAULT_LISTS.has(name))) {
    if (unclaimed.length > 0)
      console.log('\nNo health records were saved without an account (only the app\u2019s own starting settings).');
  } else {
    show(
      'Records that belong to no account. They are kept, but nobody can open them until they are assigned:',
      Object.fromEntries(unclaimed.map(([name, l]) => [name, l.withoutAccount])),
    );
    console.log('  To give them to a patient, run: npm run migrate:mongodb -- --assign-unclaimed-to=<their email>');
  }
  if (report.assigned) show('Records given to the chosen account:', report.assigned);
  if (problems.length > 0) {
    console.log('\nRecords to look at:');
    for (const p of problems.slice(0, 50)) console.log(`  [${p.outcome}] ${p.list} ${p.id}: ${p.reason}`);
    if (problems.length > 50) console.log(`  ...and ${problems.length - 50} more in the report file`);
  }
}

function printVerification(v: Verification) {
  console.log('\nVerification');
  console.log(`  records in the file:   ${v.sourceRecords}`);
  console.log(`  records in MongoDB:    ${v.importedRecords}`);
  console.log(`  duplicates:            ${v.duplicateRecords}`);
  console.log(`  failed:                ${v.failedRecords}`);
  if (v.deletedInApp > 0) console.log(`  deleted in the app:    ${v.deletedInApp}`);
  console.log(`  links between records: ${v.linksInMongo} of ${v.linksInFile} work`);
  for (const [check, ok] of Object.entries(v.checks)) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${check}`);
  console.log(v.passed ? '\nMIGRATION SUCCESSFUL: every check passed.' : '\nMIGRATION NOT COMPLETE: see the failed checks.');
}

/** Our own messages are safe to show. Those of MongoDB and the JSON reader can quote saved values. */
function safeMessage(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown error';
  if (err.name === 'Error') return err.message;
  const code = (err as { code?: unknown }).code;
  return `${err.name}${code === undefined ? '' : ` (${String(code)})`}. It is safe to run this again.`;
}

function readStore(bytes: Buffer): Record<string, unknown> {
  let json: unknown;
  try {
    json = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new Error('The file is not valid JSON, so nothing was copied. Restore it from a backup.');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('The file does not hold Svayu data.');
  return openStore(json as never) as unknown as Record<string, unknown>;
}

// ---------- Main ----------
async function main() {
  const { values: args } = parseArgs({
    options: {
      'dry-run': { type: 'boolean', default: false },
      file: { type: 'string', default: path.join(DATA_DIR, 'clinexa-store.json') },
      'assign-unclaimed-to': { type: 'string' },
      'restore-backup': { type: 'string' },
      to: { type: 'string' },
    },
  });
  if (args['restore-backup']) return restoreBackup(args['restore-backup'], args.to);

  const { errors } = checkEnvironment();
  if (errors.length > 0) throw new Error(`Please fix these settings in .env first:\n- ${errors.join('\n- ')}`);
  const dryRun = args['dry-run'];
  if (!fs.existsSync(args.file))
    throw new Error(`There is no file at ${args.file}. Use --file <path> to name another.`);
  const bytes = fs.readFileSync(args.file);
  const store = readStore(bytes);

  const report: Report = {
    dryRun,
    startedAt: new Date().toISOString(),
    file: path.basename(args.file),
    fingerprint: crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16),
    lists: {},
    problems: [],
    fieldsNotCopied: {},
    listsNotCopied: {},
    brokenLinks: {},
    adminPasscode: 'not in file',
  };

  await connectDatabase(process.env.MONGO_URL!.trim());
  console.log(`${dryRun ? 'Checking against' : 'Copying into'} the database "${mongoose.connection.name}".`);
  await checkEncryptionKey({ readOnly: dryRun });
  if (!dryRun) {
    await ensureIndexes();
    report.backup = backUp(bytes);
    console.log(`Encrypted backup saved to ${report.backup}`);
  }

  const data = new Map<RecordKey, Row[]>();
  for (const [name, value] of Object.entries(store)) {
    if (name in RECORDS) data.set(name as RecordKey, readRows(name as RecordKey, value));
    else if (name !== 'adminCredential') {
      const size = value && typeof value === 'object' ? Object.keys(value).length : 1;
      if (size > 0) report.listsNotCopied[name] = size;
    }
  }
  // A recipe's entry in the food list had no owner, so everyone could see it. The recipe says whose it is.
  const recipeOwners = new Map((data.get('customRecipes') ?? []).map((r) => [`recipe-${r?.id}`, r?.patientId]));
  data.set(
    'foodDatabase',
    (data.get('foodDatabase') ?? []).map((food) =>
      String(food?.id).startsWith('recipe-') ? { ...food, ownerId: recipeOwners.get(food.id) ?? NO_ACCOUNT_ID } : food,
    ),
  );
  countBrokenLinks(data, report);

  // Accounts come first, so that a record is never in MongoDB before the person it belongs to
  const keys = [...data.keys()].sort((a, b) => Number(b === 'users') - Number(a === 'users'));
  const accounts = new Set((data.get('users') ?? []).map((u) => u?.id));
  const outcomes: Outcomes = new Map();
  for (const key of keys) await copyList(key, data.get(key)!, report, accounts, outcomes, dryRun);
  if (!dryRun) await verify(data, report, outcomes, fs.readFileSync(args.file).equals(bytes));

  const admin = store.adminCredential as { hash: string; salt: string; claimedAt: string } | null | undefined;
  if (admin) {
    if (await findAdminCredential()) report.adminPasscode = 'already set in MongoDB';
    else if (dryRun) report.adminPasscode = 'would move';
    else {
      await claimAdminCredential({ hash: admin.hash, salt: admin.salt, claimedAt: admin.claimedAt });
      report.adminPasscode = 'moved';
    }
  }
  if (args['assign-unclaimed-to']) await assignUnclaimed(args['assign-unclaimed-to'], report, dryRun);

  printReport(report);
  if (!dryRun) {
    const file = path.join(BACKUP_DIR, `migration-report-${report.startedAt.replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify(report, null, 2), { mode: 0o600 });
    console.log(`\nFull report: ${file}`);
  }
  if (report.verification) printVerification(report.verification);
  if (report.problems.some((p) => p.outcome === 'failed') || report.verification?.passed === false) {
    console.log('\nRecords that were not copied are still in the JSON file. Correct a copy of it, and use --file <copy>.');
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error(`\nMigration stopped: ${safeMessage(err)}`);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
