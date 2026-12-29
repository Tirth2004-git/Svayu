import { csvFile } from '../csv.ts';
import { findRecords, load, RECORDS, type RecordKey, type Row } from '../repositories/records.ts';
import { addAuditLog } from './audit.ts';
import { HISTORY_ACTIONS } from './consents.ts';
import { refreshProfile } from './patientDefaults.ts';

/** Technical records that say nothing about the person's health, and hold keys of their devices. */
const LEFT_OUT = new Set<RecordKey>(['pushSubscriptions', 'pushDeliveries']);
/** Cloudinary's name for a file is of no use to the patient. */
const PRIVATE_FIELDS = ['publicId', 'resourceType'];

async function note(patientId: string, what: string) {
  const store = await load({}, ['auditLogs'], patientId);
  addAuditLog(store, 'patient', 'Patient', 'DATA_EXPORTED', patientId, what, { actorId: patientId });
  await store.save();
}

/** Every list that belongs to a patient is included, also one added to the app later. */
export async function exportEverything(patientId: string) {
  const [account] = await findRecords('users', { _id: patientId });
  const [history, familyMembers, familyMedicines, familyDoseLogs, profiles] = await Promise.all([
    findRecords('auditLogs', { target: patientId, action: { $in: HISTORY_ACTIONS } }),
    findRecords('familyMembers', { familyGroupId: patientId }),
    findRecords('familyMedicines', { familyGroupId: patientId }),
    findRecords('familyDoseLogs', { familyGroupId: patientId }),
    findRecords('patientProfiles', { _id: patientId }),
  ]);
  const records: Record<string, Row[]> = {};
  for (const key of Object.keys(RECORDS) as RecordKey[]) {
    const { owner } = RECORDS[key];
    if (!owner || owner === 'id' || LEFT_OUT.has(key)) continue;
    const rows = (await findRecords(key, { [owner]: patientId })) as Row[];
    records[key] = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([f]) => !PRIVATE_FIELDS.includes(f))));
  }
  await note(patientId, 'Downloaded all health data');
  return {
    exportedAt: new Date().toISOString(),
    account: { name: account.name, email: account.email, createdAt: account.createdAt },
    profile: profiles[0] && refreshProfile(profiles[0]),
    ...records,
    familyMembers: familyMembers.map(({ id, name, relationship, role, status }) => ({ id, name, relationship, role, status })),
    familyMedicines,
    familyDoseLogs,
    privacyHistory: history.map(({ timestamp, actorName, action, detail }) => ({ timestamp, actorName, action, detail })),
  };
}

export async function exportReports(patientId: string): Promise<string> {
  const reports = await findRecords('medicalReports', { patientId });
  await note(patientId, 'Exported medical reports');
  return csvFile(
    ['Report date', 'Report', 'Type', 'Laboratory', 'Test', 'Result', 'Unit', 'Reference range', 'Status', 'Explanation'],
    reports.flatMap((r) => {
      const report = [r.reportDate, r.title, r.reportType, r.labName];
      const tests = r.extractedFacts.map((t) => [...report, t.testName, t.result, t.unit, t.referenceRange, t.status, t.explanation]);
      return tests.length > 0 ? tests : [[...report, '', '', '', '', '', r.aiExplanation]];
    }),
  );
}

export async function exportVitals(patientId: string): Promise<string> {
  const vitals = await findRecords('vitals', { patientId });
  await note(patientId, 'Exported health vitals');
  return csvFile(
    ['Measured at', 'Type', 'Value', 'Second value', 'Unit', 'Context', 'Source', 'Entered by', 'Notes'],
    vitals.map((v) => [v.measuredAt, v.type, v.value, v.valueSecondary, v.unit, v.context, v.source, v.enteredBy, v.notes]),
  );
}
