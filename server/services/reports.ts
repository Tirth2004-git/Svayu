import { loadForPatient } from '../repositories/records.ts';
import { removeUpload } from './uploads.ts';

export async function removeReport(patientId: string, id: string) {
  const store = await loadForPatient(patientId, [['medicalReports', { _id: id }]]);
  const [report] = store.medicalReports;
  store.medicalReports = [];
  await store.save();
  if (report?.uploadId) await removeUpload(patientId, report.uploadId);
  return { ok: true };
}
