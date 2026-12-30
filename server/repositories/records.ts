/**
 * Reads and writes records in MongoDB.
 *
 * A route loads only the records it needs, changes them as plain objects, and calls save(). save()
 * compares them with what was loaded and writes only the differences, all together in a transaction
 * where MongoDB supports it. If somebody else changed one of the same records in the meantime,
 * nothing is written and ConflictError is thrown, so that the route can run again with fresh data.
 */
import mongoose, { type ClientSession, type Model } from 'mongoose';
import { canUseTransactions } from '../database/connection.ts';
import * as m from '../models/index.ts';
import { lookupHash, openFields, sealFields } from '../encryption.ts';
import { currentRole } from '../services/roles.ts';
import type { FoodItem, StoreData } from '../types.ts';

export type RecordKey = Exclude<keyof StoreData, 'adminCredential'>;
export type Row = Record<string, any>;
export type Doc = Row & { _id: string; rev: number; seq: number };
type Store = Required<StoreData>;

const DAY_MS = 86_400_000;

interface RecordSpec {
  model: Model<any>;
  /** Held as { [patientId]: record } instead of a list. */
  byPatient?: true;
  /** The field that says whose record it is. */
  owner?: 'patientId' | 'id' | 'ownerId';
  order: 'newest_first' | 'oldest_first';
  /** Fields stored readably because MongoDB searches or sorts by them. Everything else is encrypted. */
  open: readonly string[] | 'all';
  lookups?: (row: Row) => Row;
  /** Changes a record from an older version of the app while it is read. */
  upgrade?: (row: Row) => void;
  keepForMs?: { since: (row: Row) => number; duration: number };
}

const patientRows = (model: Model<any>, open: string[] = []): RecordSpec => ({
  model,
  owner: 'patientId',
  order: 'newest_first',
  open: ['patientId', ...open],
});

export const RECORDS: Record<RecordKey, RecordSpec> = {
  users: {
    model: m.User,
    owner: 'id',
    order: 'oldest_first',
    open: ['role', 'accountStatus', 'doctorStatus', 'createdAt'],
    lookups: (u) => ({ emailLookup: emailLookup(u.email) }),
    upgrade: (u) => void (u.role = currentRole(u.role)),
  },
  doctorGrants: { ...patientRows(m.DoctorGrant, ['doctorUserId']), order: 'oldest_first' },
  patientProfiles: { model: m.Patient, byPatient: true, owner: 'id', order: 'oldest_first', open: [] },
  symptomHistory: patientRows(m.SymptomRecord, ['createdAt']),
  medicalReports: patientRows(m.MedicalReport, ['uploadedAt']),
  medicines: patientRows(m.Medicine),
  medicationLogs: patientRows(m.MedicationLog, ['medicineId', 'date', 'reminderTime', 'status']),
  dietReminders: { ...patientRows(m.DietReminder, ['mealType', 'time', 'enabled']), order: 'oldest_first' },
  dietReminderLogs: patientRows(m.DietReminderLog, ['reminderId', 'date', 'status']),
  waterConfigs: { ...patientRows(m.WaterConfig), byPatient: true },
  waterLogs: patientRows(m.WaterLog, ['date', 'scheduledTime', 'status']),
  notificationPrefs: { ...patientRows(m.NotificationPreference), byPatient: true },
  familyMembers: {
    model: m.FamilyMember,
    order: 'newest_first',
    open: ['familyGroupId', 'role', 'status'],
    lookups: (f) => ({ phoneLookup: phoneLookup(f.phoneHash) }),
  },
  familyOtpChallenges: {
    model: m.OTP,
    order: 'newest_first',
    open: ['memberId', 'used', 'expiresAt'],
    keepForMs: { since: (o) => Date.parse(o.expiresAt), duration: DAY_MS },
  },
  familyDevices: { model: m.FamilyDevice, order: 'oldest_first', open: ['memberId'] },
  familyMedicines: {
    model: m.FamilyMedicine,
    order: 'newest_first',
    open: ['familyGroupId', 'memberId', 'enabled', 'paused', 'discontinued'],
  },
  familyDoseLogs: {
    model: m.FamilyDoseLog,
    order: 'newest_first',
    open: ['familyGroupId', 'memberId', 'medicineId', 'date', 'scheduledTime', 'status'],
  },
  familyDeliveries: {
    model: m.FamilyDelivery,
    order: 'newest_first',
    open: ['dedupeKey', 'familyGroupId', 'memberId', 'medicineId', 'date', 'scheduledTime', 'kind', 'status'],
    keepForMs: { since: (d) => Date.parse(d.createdAt), duration: 30 * DAY_MS },
  },
  foodLogs: patientRows(m.FoodLog, ['date', 'mealType']),
  dietPlans: patientRows(m.DietPlan, ['createdAt']),
  customRecipes: patientRows(m.Recipe),
  nutritionPrefs: { ...patientRows(m.NutritionPreference), byPatient: true },
  vitals: patientRows(m.Vital, ['measuredAt']),
  timelineEvents: patientRows(m.TimelineEvent, ['date']),
  doctorSummaries: patientRows(m.DoctorSummary, ['createdAt', 'approvedByPatient']),
  hospitals: { model: m.Hospital, order: 'newest_first', open: 'all' },
  foodDatabase: { model: m.Food, owner: 'ownerId', order: 'newest_first', open: 'all' },
  medicineReference: { model: m.MedicineReference, order: 'oldest_first', open: 'all' },
  auditLogs: {
    model: m.AuditLog,
    order: 'newest_first',
    open: ['timestamp', 'actorRole', 'action', 'target', 'actorId', 'outcome'],
    keepForMs: { since: (a) => Date.parse(a.timestamp), duration: 365 * DAY_MS },
  },
  pushSubscriptions: {
    ...patientRows(m.PushSubscription),
    order: 'oldest_first',
    lookups: (s) => ({ endpointLookup: endpointLookup(s.endpoint) }),
  },
  pushDeliveries: {
    ...patientRows(m.PushDelivery, [
      'subscriptionId',
      'medicineId',
      'tokenHash',
      'status',
      'nextAttemptAt',
      'createdAt',
    ]),
    order: 'oldest_first',
    keepForMs: { since: (d) => d.createdAt, duration: 3 * DAY_MS },
  },
  uploads: patientRows(m.Upload, ['kind', 'createdAt']),
  prescriptions: patientRows(m.Prescription, ['createdAt', 'verificationStatus']),
};

export const emailLookup = (email: string) => lookupHash('email', email.trim().toLowerCase());
export const phoneLookup = (phoneHash: string) => lookupHash('phone', phoneHash);
export const endpointLookup = (endpoint: string) => lookupHash('push', endpoint);

/** Someone else changed the same records first. Nothing was written. */
export class ConflictError extends Error {
  constructor() {
    super('The record was changed by someone else at the same time.');
    this.name = 'ConflictError';
  }
}

/** The account was erased while the request was still working, so nothing may be saved for it. */
export class AccountGoneError extends Error {
  constructor() {
    super('This account no longer exists.');
    this.name = 'AccountGoneError';
  }
}

// ---------- One record to and from MongoDB ----------
let lastSeq = 0;
export function nextSeq(): number {
  lastSeq = Math.max(lastSeq + 1, Date.now() * 1000);
  return lastSeq;
}

export function recordId(key: RecordKey, row: Row): string {
  if (key === 'pushDeliveries') return `${row.subscriptionId}|${row.key}`;
  return RECORDS[key].byPatient ? (row.patientId ?? row.id) : row.id;
}

/** Throws a Mongoose ValidationError or StrictModeError when a record does not match its schema. */
export async function validateRecord(key: RecordKey, row: Row): Promise<void> {
  const { model } = RECORDS[key];
  await new model({ ...row, _id: recordId(key, row) }).validate();
}

const STORAGE_FIELDS = [
  '_id',
  'sealed',
  'rev',
  'seq',
  'expireAt',
  'savedAt',
  'migratedFrom',
  'emailLookup',
  'phoneLookup',
  'endpointLookup',
];

/** `keepFrom` counts a limited keeping time from then instead of from an older record's own date. */
export function encodeRecord(key: RecordKey, row: Row, keepFrom = 0): { set: Row; unset: Row } {
  const spec = RECORDS[key];
  const { model } = spec;
  const _id = recordId(key, row);
  // A patient's own recipe is private even though it sits in the public food list
  const open = key === 'foodDatabase' && row.ownerId ? ['ownerId'] : spec.open;
  const set: Row = { savedAt: new Date(), ...spec.lookups?.(row) };
  const unset: Row = {};
  if (open === 'all') {
    for (const [name, value] of Object.entries(row)) if (name !== 'id' && value !== undefined) set[name] = value;
    for (const name of Object.keys(model.schema.paths)) {
      if (!(name in set) && !STORAGE_FIELDS.includes(name) && name !== 'id') unset[name] = '';
    }
  } else {
    const sealed: Row = {};
    for (const [name, value] of Object.entries(row)) {
      if (name === 'id' || value === undefined) continue;
      if (open.includes(name)) set[name] = value;
      else sealed[name] = value;
    }
    for (const name of open) if (!(name in set)) unset[name] = '';
    set.sealed = sealFields(sealed, `${model.collection.name}/${_id}`);
  }
  if (spec.keepForMs) {
    const since = spec.keepForMs.since(row);
    set.expireAt = new Date(Math.max(Number.isFinite(since) ? since : Date.now(), keepFrom) + spec.keepForMs.duration);
  }
  return { set, unset };
}

export function newDocument(key: RecordKey, row: Row, seq: number, keepFrom?: number): Doc {
  return { _id: recordId(key, row), rev: 1, seq, ...encodeRecord(key, row, keepFrom).set };
}

export function decodeRecord(key: RecordKey, doc: Doc): Row {
  const row: Row = {};
  if (key !== 'pushDeliveries' && !(RECORDS[key].byPatient && key !== 'patientProfiles')) row.id = doc._id;
  for (const [name, value] of Object.entries(doc)) if (!STORAGE_FIELDS.includes(name)) row[name] = value;
  if (doc.sealed) Object.assign(row, openFields(doc.sealed, `${RECORDS[key].model.collection.name}/${doc._id}`));
  RECORDS[key].upgrade?.(row);
  return row;
}

// ---------- Loading ----------
export interface Query {
  where: Row;
  /** Keeps the newest ones when there are more. */
  limit?: number;
  skip?: number;
}

async function fetchDocs(key: RecordKey, { where, limit, skip }: Query): Promise<Doc[]> {
  const { model, order } = RECORDS[key];
  // Cut from the newest end, whichever way the list is shown
  let cursor = model.collection.find(where as object).sort({ seq: -1 });
  if (skip) cursor = cursor.skip(skip);
  if (limit) cursor = cursor.limit(limit);
  const docs = (await cursor.toArray()) as unknown as Doc[];
  return order === 'newest_first' ? docs : docs.reverse();
}

/** Reads records without tracking changes to them. */
export async function findRecords<K extends RecordKey>(
  key: K,
  where: Row,
  limit?: number,
  skip?: number,
): Promise<Store[K] extends Array<infer T> ? T[] : Store[K] extends Record<string, infer T> ? T[] : never> {
  const docs = await fetchDocs(key, { where, limit, skip });
  return docs.map((d) => decodeRecord(key, d)) as never;
}

type Loaded<K extends RecordKey> = Pick<Store, K> & { save: () => Promise<void> };
type Queries = Partial<Record<RecordKey, Query>>;
type Tracked = Map<string, { json: string; rev: number }>;

/**
 * Loads the records that match each query. Lists named in `append` start empty and are only added to,
 * which avoids reading a whole history to write one line.
 */
export async function load<Q extends Queries, A extends RecordKey = never>(
  queries: Q,
  append: readonly A[] = [],
  accountId?: string,
): Promise<Loaded<(keyof Q & RecordKey) | A>> {
  const store: Row = {};
  const tracked = new Map<RecordKey, Tracked>();
  for (const key of append) {
    store[key] = RECORDS[key].byPatient ? {} : [];
    tracked.set(key, new Map());
  }
  await Promise.all(
    (Object.entries(queries) as [RecordKey, Query][]).map(async ([key, query]) => {
      const docs = await fetchDocs(key, query);
      const seen: Tracked = new Map();
      const rows = docs.map((doc) => {
        const row = decodeRecord(key, doc);
        seen.set(doc._id, { json: JSON.stringify(row), rev: doc.rev });
        return row;
      });
      store[key] = RECORDS[key].byPatient ? Object.fromEntries(rows.map((r) => [recordId(key, r), r])) : rows;
      tracked.set(key, seen);
    }),
  );
  store.save = () => save(store, tracked, accountId);
  return store as Loaded<(keyof Q & RecordKey) | A>;
}

/** A list name, or a name with either how many of the newest to read or which ones. */
type Entry = RecordKey | readonly [RecordKey, number | Row];
type EntryKey<E> = E extends readonly [infer K extends RecordKey, unknown] ? K : E extends RecordKey ? E : never;

/** Loads one patient's own records, and nobody else's. */
export function loadForPatient<const L extends readonly Entry[], const A extends readonly RecordKey[] = []>(
  patientId: string,
  entries: L,
  append?: A,
): Promise<Loaded<EntryKey<L[number]> | A[number]>> {
  const queries: Queries = {};
  for (const entry of entries) {
    const [key, option] = typeof entry === 'string' ? [entry, undefined] : entry;
    const { owner } = RECORDS[key];
    if (!owner) throw new Error(`${key} does not belong to a single patient.`);
    const mine = owner === 'id' ? { _id: patientId } : { [owner]: patientId };
    // The owner comes last, so no filter can widen the search to someone else's records
    queries[key] = typeof option === 'number' ? { where: mine, limit: option } : { where: { ...option, ...mine } };
  }
  return load(queries, append ?? [], patientId) as never;
}

// ---------- Saving ----------
interface PendingWrite {
  key: RecordKey;
  ops: any[];
  updates: number;
  deletes: number;
}

async function save(store: Row, tracked: Map<RecordKey, Tracked>, accountId?: string): Promise<void> {
  const writes: PendingWrite[] = [];
  const nextTracked = new Map<RecordKey, Tracked>();

  for (const [key, before] of tracked) {
    const spec = RECORDS[key];
    const rows: Row[] = Array.isArray(store[key]) ? store[key] : Object.values(store[key]);
    const after: Tracked = new Map();
    const ops: any[] = [];
    const added: Row[] = [];
    let updates = 0;

    for (const row of rows) {
      const _id = recordId(key, row);
      const json = JSON.stringify(row);
      const known = before.get(_id);
      if (!known) {
        added.push(row);
        after.set(_id, { json, rev: 1 });
        continue;
      }
      if (known.json === json) {
        after.set(_id, known);
        continue;
      }
      await validateRecord(key, row);
      const { set, unset } = encodeRecord(key, row);
      ops.push({
        updateOne: {
          filter: { _id, rev: known.rev },
          update: { $set: set, $inc: { rev: 1 }, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
        },
      });
      updates += 1;
      after.set(_id, { json, rev: known.rev + 1 });
    }
    // The newest record gets the highest number, whichever end of the list it was added to
    if (spec.order === 'newest_first') added.reverse();
    for (const row of added) {
      await validateRecord(key, row);
      const document = newDocument(key, row, nextSeq());
      ops.push({ insertOne: { document } });
    }
    const removed = [...before].filter(([_id]) => !after.has(_id));
    // Deletes go first, so a replacement can reuse a unique value
    ops.unshift(...removed.map(([_id, { rev }]) => ({ deleteOne: { filter: { _id, rev } } })));
    if (ops.length > 0) writes.push({ key, ops, updates, deletes: removed.length });
    nextTracked.set(key, after);
  }
  if (writes.length === 0) return;

  const run = async (session?: ClientSession) => {
    if (
      accountId &&
      !(await m.User.collection.findOne({ _id: accountId as never }, { session, projection: { _id: 1 } }))
    ) {
      throw new AccountGoneError();
    }
    for (const write of writes) {
      const result = await RECORDS[write.key].model.collection.bulkWrite(write.ops, { session, ordered: true });
      if (result.matchedCount !== write.updates || result.deletedCount !== write.deletes) throw new ConflictError();
    }
  };
  try {
    const single = writes.length === 1 && writes[0].ops.length === 1;
    if (single || !canUseTransactions()) await run();
    else await inTransaction(run);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ConflictError(); // Someone added the same record first
    throw err;
  }
  for (const [key, after] of nextTracked) tracked.set(key, after);
}

export async function inTransaction<T>(work: (session?: ClientSession) => Promise<T>): Promise<T> {
  if (!canUseTransactions()) return work();
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } finally {
    await session.endSession();
  }
}

// ---------- Public foods ----------
let publicFoods: { items: FoodItem[]; loadedAt: number } | null = null;
const FOOD_CACHE_MS = 10 * 60_000;

/** The public food table (kept in memory, since it rarely changes) with this patient's own recipes first. */
export async function foodsFor(patientId: string): Promise<FoodItem[]> {
  const own = await findRecords('foodDatabase', { ownerId: patientId });
  if (!publicFoods || Date.now() - publicFoods.loadedAt > FOOD_CACHE_MS) {
    publicFoods = { items: await findRecords('foodDatabase', { ownerId: { $exists: false } }), loadedAt: Date.now() };
  }
  return [...own, ...publicFoods.items];
}

export function countRecords(key: RecordKey, where: Row = {}): Promise<number> {
  return RECORDS[key].model.collection.countDocuments(where as object);
}
