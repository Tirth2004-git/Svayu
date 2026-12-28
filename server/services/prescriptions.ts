import { findRecords, loadForPatient } from '../repositories/records.ts';
import { HttpError } from '../utils/http.ts';
import { removeUpload } from './uploads.ts';

export async function listPrescriptions(patientId: string) {
  return { prescriptions: await findRecords('prescriptions', { patientId: patientId }, 100) };
}

export async function confirmPrescription(patientId: string, id: string) {
  const store = await loadForPatient(patientId, [['prescriptions', { _id: id }]]);
  const [prescription] = store.prescriptions;
  if (!prescription) throw new HttpError(404, 'Prescription not found.');
  prescription.verificationStatus = 'confirmed_by_patient';
  await store.save();
  return { prescription };
}

export async function removePrescription(patientId: string, id: string) {
  const store = await loadForPatient(patientId, [['prescriptions', { _id: id }]]);
  const [prescription] = store.prescriptions;
  if (!prescription) throw new HttpError(404, 'Prescription not found.');
  store.prescriptions = [];
  await store.save();
  if (prescription.uploadId) await removeUpload(patientId, prescription.uploadId);
  return { ok: true };
}
