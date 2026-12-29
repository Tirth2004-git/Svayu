import { z } from 'zod';
import { checkAddress } from '../locations/index.ts';
import { countRecords, findRecords, loadForPatient } from '../repositories/records.ts';
import { PAGED, type pageOfRecordsSchema, type updateProfileSchema } from '../validators/patient.ts';
import { addAuditLog } from './audit.ts';
import { applyConsents, CONSENT_KEYS, HISTORY_ACTIONS } from './consents.ts';
import { ensurePatientReminders, ensureProfile, neverEntered, refreshProfile, REMINDER_SETTINGS } from './patientDefaults.ts';

// The dashboard shows the newest entries. Older ones stay stored, and /patient/records pages through them.
const RECENT = 200;
const RECENT_LOGS = 2000;

export async function loadDashboard(patientId: string) {
  const store = await loadForPatient(patientId, [
    ...REMINDER_SETTINGS,
    ['symptomHistory', RECENT],
    ['medicalReports', RECENT],
    'medicines',
    ['medicationLogs', RECENT_LOGS],
    ['dietReminderLogs', RECENT_LOGS],
    ['waterLogs', RECENT_LOGS],
    ['foodLogs', RECENT_LOGS],
    ['dietPlans', RECENT],
    ['vitals', RECENT_LOGS],
    ['timelineEvents', RECENT_LOGS],
    ['doctorSummaries', RECENT],
  ]);
  const profile = ensureProfile(store, patientId);
  const rem = ensurePatientReminders(store, patientId);
  return {
    profile,
    symptomHistory: store.symptomHistory,
    medicalReports: store.medicalReports,
    medicines: store.medicines,
    medicationLogs: store.medicationLogs,
    dietReminders: rem.dietReminders,
    dietReminderLogs: store.dietReminderLogs,
    waterConfig: rem.waterConfig,
    waterLogs: store.waterLogs,
    notificationPrefs: rem.notificationPrefs,
    foodLogs: store.foodLogs,
    dietPlans: store.dietPlans,
    vitals: store.vitals.sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime()),
    timelineEvents: store.timelineEvents.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    doctorSummaries: store.doctorSummaries,
  };
}

export async function updateProfile(patientId: string, input: z.infer<typeof updateProfileSchema>) {
  const store = await loadForPatient(patientId, ['patientProfiles'], ['auditLogs']);
  const profile = ensureProfile(store, patientId);
  const { address, ...fields } = input;
  const consents = Object.fromEntries(CONSENT_KEYS.map((key) => [key, fields[key]]));
  for (const key of CONSENT_KEYS) delete fields[key];
  // Once anything is entered, the age and sex an earlier version filled in must not count as entered too
  if (neverEntered(profile) && fields.dateOfBirth && !fields.sex) profile.sex = '';
  if (fields.dateOfBirth === '' && profile.dateOfBirth) profile.age = 0;
  Object.assign(profile, fields, { updatedAt: new Date().toISOString() });
  if (address === null) delete profile.address;
  else if (address) {
    profile.address = await checkAddress(address);
    profile.district = profile.address.district || profile.address.state;
  }
  applyConsents(store, profile, consents);
  refreshProfile(profile);
  addAuditLog(
    store,
    'patient',
    profile.fullName || 'Patient',
    'PROFILE_UPDATE',
    patientId,
    'Updated profile or consent preferences',
    { actorId: patientId },
  );
  await store.save();
  return { profile };
}

/** Who was allowed what, and which doctors looked, newest first. */
export async function privacyHistory(patientId: string) {
  const logs = await findRecords('auditLogs', { target: patientId, action: { $in: HISTORY_ACTIONS } }, 200);
  return { history: logs.map(({ id, timestamp, actorName, action, detail }) => ({ id, timestamp, actorName, action, detail })) };
}

export async function pageOfRecords(patientId: string, input: z.infer<typeof pageOfRecordsSchema>) {
  const { kind, page, limit } = input;
  const where = { patientId: patientId };
  const [records, total] = await Promise.all([
    findRecords(PAGED[kind], where, limit, (page - 1) * limit),
    countRecords(PAGED[kind], where),
  ]);
  return { records, page, limit, total, hasMore: page * limit < total };
}
