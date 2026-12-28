import { z } from 'zod';
import { emailLookup, findRecords, loadForPatient } from '../repositories/records.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import type { grantDoctorSchema } from '../validators/patient.ts';
import { addAuditLog } from './audit.ts';

export async function listMyDoctors(patientId: string) {
  const grants = await findRecords('doctorGrants', { patientId: patientId });
  const doctors = await findRecords('users', { _id: { $in: grants.map((g) => g.doctorUserId) }, role: 'doctor' });
  return {
    doctors: grants.flatMap((g) => {
      const doctor = doctors.find((d) => d.id === g.doctorUserId);
      return doctor ? [{ id: doctor.id, name: doctor.name, email: doctor.email, grantedAt: g.createdAt }] : [];
    }),
  };
}

export async function grantDoctor(patientId: string, input: z.infer<typeof grantDoctorSchema>, actorName: string) {
  const [doctor] = await findRecords('users', {
    emailLookup: emailLookup(input.email),
    role: 'doctor',
    doctorStatus: 'approved',
  });
  if (!doctor) throw new HttpError(404, 'No approved doctor account uses that email.');
  const store = await loadForPatient(patientId, [['doctorGrants', { doctorUserId: doctor.id }]], ['auditLogs']);
  if (store.doctorGrants.length === 0) {
    store.doctorGrants.push({
      id: makeId('dgr'),
      patientId,
      doctorUserId: doctor.id,
      createdAt: new Date().toISOString(),
    });
    addAuditLog(
      store,
      'patient',
      actorName,
      'DOCTOR_ACCESS_GRANTED',
      patientId,
      `Allowed ${doctor.name}`,
    );
    await store.save();
  }
  return { doctor: { id: doctor.id, name: doctor.name, email: doctor.email } };
}

export async function removeDoctor(patientId: string, doctorId: string, actorName: string) {
  const store = await loadForPatient(
    patientId,
    [['doctorGrants', { doctorUserId: doctorId }]],
    ['auditLogs'],
  );
  if (store.doctorGrants.length === 0) throw new HttpError(404, 'That doctor does not have access.');
  store.doctorGrants = [];
  addAuditLog(
    store,
    'patient',
    actorName,
    'DOCTOR_ACCESS_REMOVED',
    patientId,
    'Removed doctor access',
  );
  await store.save();
  return { ok: true };
}
