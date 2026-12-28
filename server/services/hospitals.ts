import { z } from 'zod';
import { extractHospitalsFromCSV, hospitalsToCSV } from '../csv.ts';
import { findRecords, load } from '../repositories/records.ts';
import { GUJARAT_DISTRICTS } from '../seedData.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import type { addHospitalSchema, importHospitalsSchema, verifyHospitalSchema } from '../validators/admin.ts';
import type { searchHospitalsSchema } from '../validators/hospitals.ts';
import { addAuditLog } from './audit.ts';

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

export async function verifyHospital(id: string, input: z.infer<typeof verifyHospitalSchema>) {
  const store = await load({ hospitals: { where: { _id: id } } }, ['auditLogs']);
  const hosp = store.hospitals[0];
  if (!hosp) throw new HttpError(404, 'Hospital not found.');
  hosp.verificationStatus = input.status;
  hosp.verifiedAt = input.status === 'verified' ? new Date().toISOString().slice(0, 10) : undefined;
  addAuditLog(store, 'admin', 'Admin', 'HOSPITAL_VERIFICATION', hosp.name, `Set status to ${input.status}`);
  await store.save();
  return { hospital: hosp };
}

export async function addHospital(input: z.infer<typeof addHospitalSchema>) {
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
  addAuditLog(store, 'admin', 'Admin', 'HOSPITAL_ADD', hosp.name, `Added hospital in ${hosp.district}`);
  await store.save();
  return { hospital: hosp };
}

export async function importHospitals(input: z.infer<typeof importHospitalsSchema>) {

  const extracted = extractHospitalsFromCSV(input.csvText, input.defaultVerificationStatus, 1000);
  if (extracted.valid.length === 0) {
    throw new HttpError(400, extracted.errors[0]?.reason || 'No valid hospital rows found in CSV.', { errors: extracted.errors.slice(0, 20) });
  }

  const store = await load({ hospitals: { where: {} } }, ['auditLogs']);
  const existingMap = new Map<string, number>();
  store.hospitals.forEach((h, idx) => {
    existingMap.set(`${h.name.trim().toLowerCase()}|${h.district.trim().toLowerCase()}`, idx);
  });

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  const newEntries = [];
  for (const row of extracted.valid) {
    const dedupeKey = `${row.name.trim().toLowerCase()}|${row.district.trim().toLowerCase()}`;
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

  addAuditLog(
    store,
    'admin',
    'Admin',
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
