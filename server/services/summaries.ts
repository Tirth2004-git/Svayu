import { loadForPatient } from '../repositories/records.ts';
import { HttpError } from '../utils/http.ts';
import { addAuditLog } from './audit.ts';
import { ensureProfile } from './patientDefaults.ts';

export async function approveSummary(patientId: string, id: string) {
  const store = await loadForPatient(
    patientId,
    ['patientProfiles', ['doctorSummaries', { _id: id }]],
    ['auditLogs'],
  );
  const sum = store.doctorSummaries.find((s) => s.id === id);
  if (!sum) throw new HttpError(404, 'Summary not found.');
  if (!ensureProfile(store, patientId).shareSummariesConsent) {
    throw new HttpError(403, 'Sharing with doctors is turned off. Turn it on in Profile & Privacy before approving a summary.');
  }
  sum.approvedByPatient = true;
  addAuditLog(store, 'patient', 'Patient', 'SUMMARY_APPROVED', sum.id, 'Approved Doctor Visit Summary for sharing');
  await store.save();
  return { summary: sum };
}
