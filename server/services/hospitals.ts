import { z } from 'zod';
import { extractHospitalsFromCSV, hospitalsToCSV } from '../csv.ts';
import { AuditLog, Hospital } from '../models/index.ts';
import { findRecords, inTransaction, load, newDocument, nextSeq } from '../repositories/records.ts';
import { GUJARAT_DISTRICTS } from '../seedData.ts';
import type { AuditLog as AuditEntry, HospitalRecord } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import type {
  addHospitalSchema,
  deleteAllHospitalsSchema,
  importHospitalsSchema,
  updateHospitalSchema,
  verifyHospitalSchema,
} from '../validators/admin.ts';
import type { searchHospitalsSchema } from '../validators/hospitals.ts';
import { addAuditLog } from './audit.ts';

/** The signed-in admin, for the audit log. */
export interface Admin {
  userId: string;
  name: string;
}
type ImportInput = z.infer<typeof importHospitalsSchema>;

const audit = (store: { auditLogs: AuditEntry[] }, admin: Admin, action: string, target: string, detail: string) =>
  addAuditLog(store, 'admin', admin.name, action, target, detail, { actorId: admin.userId });

const today = () => new Date().toISOString().slice(0, 10);

export async function searchHospitals(input: z.infer<typeof searchHospitalsSchema>) {
  const { district, type, verifiedOnly, limit, offset } = input;
  const q = input.q.toLowerCase().trim();
  const specialty = input.specialty.toLowerCase();

  const candidates = await findRecords('hospitals', {
    ...(district !== 'all' ? { district } : {}),
    ...(type !== 'all' ? { type } : {}),
    ...(verifiedOnly === 'true' ? { verificationStatus: 'verified' } : {}),
  });
  const contains = (list: string[], text: string) => list.some((s) => s.toLowerCase().includes(text));
  const hospitals = candidates.filter(
    (h) =>
      (specialty === 'all' || contains([...h.specialties, ...h.departments], specialty)) &&
      (!q || contains([h.name, h.district, ...h.specialties, ...h.departments], q)),
  );

  // Sort verified first, never paid placement
  const rank = (status: string) => (status === 'verified' ? 0 : 1);
  hospitals.sort((a, b) => rank(a.verificationStatus) - rank(b.verificationStatus) || a.name.localeCompare(b.name));

  return {
    hospitals: hospitals.slice(offset, limit ? offset + limit : undefined),
    totalCount: hospitals.length,
    districts: GUJARAT_DISTRICTS,
  };
}

export async function verifyHospital(id: string, input: z.infer<typeof verifyHospitalSchema>, admin: Admin) {
  const store = await load({ hospitals: { where: { _id: id } } }, ['auditLogs']);
  const hosp = store.hospitals[0];
  if (!hosp) throw new HttpError(404, 'Hospital not found.');
  hosp.verificationStatus = input.status;
  hosp.verifiedAt = input.status === 'verified' ? today() : undefined;
  audit(store, admin, 'HOSPITAL_VERIFICATION', hosp.id, `Set ${hosp.name} to ${input.status}`);
  await store.save();
  return { hospital: hosp };
}

export async function addHospital(input: z.infer<typeof addHospitalSchema>, admin: Admin) {
  const store = await load({}, ['hospitals', 'auditLogs']);
  const hosp = {
    id: makeId('hosp'),
    ...input,
    departments: input.specialties,
    doctors: ['OPD Duty Specialists'],
    verificationStatus: 'pending' as const,
    sourceRef: 'Admin entry (pending verification)',
  };
  store.hospitals.unshift(hosp);
  audit(store, admin, 'HOSPITAL_ADD', hosp.id, `Added ${hosp.name} in ${hosp.district}`);
  await store.save();
  return { hospital: hosp };
}

export async function getHospital(id: string) {
  const [hospital] = await findRecords('hospitals', { _id: id });
  if (!hospital) throw new HttpError(404, 'Hospital not found.');
  return { hospital };
}

export async function updateHospital(id: string, input: z.infer<typeof updateHospitalSchema>, admin: Admin) {
  const store = await load({ hospitals: { where: { _id: id } } }, ['auditLogs']);
  const hosp = store.hospitals[0];
  if (!hosp) throw new HttpError(404, 'Hospital not found.');
  const { lat, lng, ...rest } = input;
  const next: HospitalRecord = {
    ...hosp,
    ...rest,
    lat: lat === undefined ? hosp.lat : (lat ?? undefined),
    lng: lng === undefined ? hosp.lng : (lng ?? undefined),
  };
  // Both or none: half a position must not look like a real one
  if ((next.lat === undefined) !== (next.lng === undefined)) {
    const note = 'Enter both latitude and longitude, or leave both empty.';
    throw new HttpError(400, note, { fields: { [next.lat === undefined ? 'lat' : 'lng']: note } });
  }
  if (next.verificationStatus !== hosp.verificationStatus) {
    next.verifiedAt = next.verificationStatus === 'verified' ? today() : undefined;
  }
  const changed = (Object.keys(input) as Array<keyof typeof input>).filter(
    (field) => JSON.stringify(next[field]) !== JSON.stringify(hosp[field]),
  );
  if (changed.length === 0) return { hospital: hosp, updatedCount: 0 };
  store.hospitals[0] = next;
  audit(store, admin, 'HOSPITAL_UPDATE', id, `Changed ${next.name}: ${changed.join(', ')} (1 record)`);
  await store.save();
  return { hospital: next, updatedCount: 1 };
}

export async function deleteHospital(id: string, admin: Admin) {
  const store = await load({ hospitals: { where: { _id: id } } }, ['auditLogs']);
  const hosp = store.hospitals[0];
  if (!hosp) throw new HttpError(404, 'Hospital not found. It may have been deleted already.');
  store.hospitals = [];
  audit(store, admin, 'HOSPITAL_DELETE', id, `Deleted ${hosp.name}, ${hosp.district} (1 record)`);
  await store.save();
  return { deletedCount: 1, hospital: { id, name: hosp.name } };
}

/**
 * Empties the hospital collection, and no other. Nothing is deleted when the number of hospitals is not the
 * one the admin confirmed, so a second click or an import in the meantime cannot delete anything unseen.
 */
export async function deleteAllHospitals(input: z.infer<typeof deleteAllHospitalsSchema>, admin: Admin) {
  return inTransaction(async (session) => {
    const currentCount = await Hospital.collection.countDocuments({}, { session });
    if (currentCount !== input.expectedCount) {
      const note = `Nothing was deleted, because the directory has changed. It now has ${currentCount} hospitals. Please check and confirm again.`;
      throw new HttpError(409, note, { currentCount });
    }
    const { deletedCount } = await Hospital.collection.deleteMany({}, { session });
    const log = { auditLogs: [] as AuditEntry[] };
    audit(log, admin, 'HOSPITAL_DELETE_ALL', 'hospitals', `Deleted all hospitals (${deletedCount} records)`);
    await AuditLog.collection.insertOne(newDocument('auditLogs', log.auditLogs[0], nextSeq()) as never, { session });
    return { deletedCount };
  });
}

const MAX_CSV_ROWS = 1000;

const same = (text: string) => text.trim().toLowerCase();
const matchKey = (h: Pick<HospitalRecord, 'name' | 'district'>) => `${same(h.name)}|${same(h.district)}`;

function readHospitalCsv(input: ImportInput) {
  const extracted = extractHospitalsFromCSV(input.csvText, input.defaultVerificationStatus, MAX_CSV_ROWS);
  if (extracted.valid.length === 0) {
    throw new HttpError(400, extracted.errors[0]?.reason || 'No valid hospital rows found in CSV.', { errors: extracted.errors.slice(0, 20) });
  }
  return extracted;
}

/** What an import would do. Nothing is saved. */
export async function previewHospitalImport(input: ImportInput) {
  const extracted = readHospitalCsv(input);
  const hospitals = await findRecords('hospitals', {});
  const existing = new Set(hospitals.map(matchKey));
  // "Civil Hospital, Surat" and "Civil Hospital Surat", or two names with one phone number
  const nameKey = (h: Pick<HospitalRecord, 'name' | 'district'>) =>
    `name|${same(h.name).replace(/[^\p{L}\p{M}\p{N}]/gu, '')}|${same(h.district)}`;
  const phoneKey = (h: Pick<HospitalRecord, 'phone' | 'district'>) => {
    const digits = h.phone.replace(/\D/g, '');
    return digits.length >= 8 ? `phone|${digits}|${same(h.district)}` : '';
  };
  const similar = new Map<string, string>();
  const remember = (h: Pick<HospitalRecord, 'name' | 'district' | 'phone'>) => {
    for (const key of [nameKey(h), phoneKey(h)]) if (key && !similar.has(key)) similar.set(key, h.name);
  };
  hospitals.forEach(remember);

  const seen = new Set<string>();
  const possibleDuplicates: Array<{ name: string; district: string; similarTo: string }> = [];
  let newCount = 0;
  let existingCount = 0;
  let repeatedInFile = 0;
  for (const row of extracted.valid) {
    const key = matchKey(row);
    if (existing.has(key)) existingCount += 1;
    else if (seen.has(key)) repeatedInFile += 1;
    else {
      newCount += 1;
      const similarTo = similar.get(nameKey(row)) ?? similar.get(phoneKey(row));
      if (similarTo) possibleDuplicates.push({ name: row.name, district: row.district, similarTo });
      remember(row);
    }
    seen.add(key);
  }
  return {
    totalRows: extracted.totalRows,
    /** Rows after the limit are not read. */
    ignoredRows: Math.max(0, extracted.totalRows - MAX_CSV_ROWS),
    newCount,
    existingCount,
    repeatedInFile,
    possibleDuplicateCount: possibleDuplicates.length,
    possibleDuplicates: possibleDuplicates.slice(0, 25),
    errorCount: extracted.errors.length,
    errors: extracted.errors.slice(0, 25),
    currentTotal: hospitals.length,
  };
}

export async function importHospitals(input: ImportInput, admin: Admin) {
  const extracted = readHospitalCsv(input);

  const store = await load({ hospitals: { where: {} } }, ['auditLogs']);
  const existingMap = new Map<string, number>();
  store.hospitals.forEach((h, idx) => {
    existingMap.set(matchKey(h), idx);
  });

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  const newEntries = [];
  for (const row of extracted.valid) {
    const dedupeKey = matchKey(row);
    const existingIdx = existingMap.get(dedupeKey);
    if (existingIdx !== undefined) {
      if (input.updateDuplicates && existingIdx >= 0) {
        const current = store.hospitals[existingIdx];
        store.hospitals[existingIdx] = {
          ...current,
          ...row,
          id: current.id,
          // Correcting an address or phone number does not undo or grant a verification
          ...(input.defaultVerificationStatus === 'verified'
            ? {}
            : { verificationStatus: current.verificationStatus, verifiedAt: current.verifiedAt }),
        };
        updatedCount += 1;
      } else {
        skippedCount += 1;
      }
      continue;
    }

    const record = {
      id: makeId('hosp'),
      ...row,
    };
    newEntries.push(record);
    existingMap.set(dedupeKey, -1); // prevent duplicates within same CSV
    addedCount += 1;
  }

  if (newEntries.length > 0) {
    store.hospitals.unshift(...newEntries);
  }

  audit(
    store,
    admin,
    'HOSPITAL_BULK_IMPORT',
    'hospitals',
    `CSV import: added ${addedCount}, updated ${updatedCount}, skipped ${skippedCount}, errors ${extracted.errors.length}`,
  );
  await store.save();

  return {
    totalRows: extracted.totalRows,
    addedCount,
    updatedCount,
    skippedCount,
    errorCount: extracted.errors.length,
    errors: extracted.errors.slice(0, 25),
    totalHospitals: store.hospitals.length,
  };
}

export async function exportHospitals(): Promise<string> {
  const hospitals = await findRecords('hospitals', {});
  return hospitalsToCSV(hospitals.sort((a, b) => a.district.localeCompare(b.district) || a.name.localeCompare(b.name)));
}
