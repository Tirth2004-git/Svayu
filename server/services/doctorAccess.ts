import { z } from 'zod';
import { emailLookup, findRecords, loadForPatient } from '../repositories/records.ts';
import type { DoctorPermissions } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import type { doctorPermissionsSchema, grantDoctorSchema } from '../validators/patient.ts';
import { addAuditLog } from './audit.ts';
import { allowedTo, applyConsents, consentsFor, permissionsOf, PERMISSIONS } from './consents.ts';
import { ensureProfile, refreshProfile } from './patientDefaults.ts';

const listed = (permissions: DoctorPermissions) =>
  PERMISSIONS.filter((p) => permissions[p]).join(', ') || 'basic details only';

export async function listMyDoctors(patientId: string) {
  const [grants, [profile]] = await Promise.all([
    findRecords('doctorGrants', { patientId }),
    findRecords('patientProfiles', { _id: patientId }),
  ]);
  const doctors = await findRecords('users', { _id: { $in: grants.map((g) => g.doctorUserId) }, role: 'doctor' });
  return {
    doctors: grants.flatMap((g) => {
      const doctor = doctors.find((d) => d.id === g.doctorUserId);
      if (!doctor || !profile) return [];
      const works = doctor.doctorStatus === 'approved' && doctor.accountStatus !== 'disabled';
      return [
        {
          id: doctor.id,
          name: doctor.name,
          email: doctor.email,
          specialization: doctor.specialization || '',
          grantedAt: g.createdAt,
          /** Paused: the grant stays, but the general switch or the doctor's own account is off. */
          status: works && profile.doctorAccessConsent ? 'active' : 'paused',
          permissions: permissionsOf(g),
          allowedNow: allowedTo(refreshProfile(profile), g),
        },
      ];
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
  const store = await loadForPatient(
    patientId,
    ['patientProfiles', ['doctorGrants', { doctorUserId: doctor.id }]],
    ['auditLogs'],
  );
  if (store.doctorGrants.length === 0) {
    const { permissions } = input;
    store.doctorGrants.push({
      id: makeId('dgr'),
      patientId,
      doctorUserId: doctor.id,
      createdAt: new Date().toISOString(),
      permissions,
    });
    addAuditLog(store, 'patient', actorName, 'DOCTOR_ACCESS_GRANTED', patientId, `Allowed ${doctor.name}: ${listed(permissions)}`, {
      actorId: patientId,
    });
    if (input.switchOnConsents) applyConsents(store, ensureProfile(store, patientId), consentsFor(permissions));
    await store.save();
  }
  return { doctor: { id: doctor.id, name: doctor.name, email: doctor.email } };
}

async function loadGrant(patientId: string, doctorId: string) {
  const store = await loadForPatient(
    patientId,
    ['patientProfiles', ['doctorGrants', { doctorUserId: doctorId }]],
    ['auditLogs'],
  );
  if (store.doctorGrants.length === 0) throw new HttpError(404, 'That doctor does not have access.');
  const [doctor] = await findRecords('users', { _id: doctorId, role: 'doctor' });
  return { store, doctorName: doctor?.name ?? 'a doctor' };
}

export async function changeDoctor(patientId: string, doctorId: string, input: z.infer<typeof doctorPermissionsSchema>) {
  const { store, doctorName } = await loadGrant(patientId, doctorId);
  const profile = ensureProfile(store, patientId);
  store.doctorGrants[0].permissions = input.permissions;
  addAuditLog(
    store,
    'patient',
    profile.fullName || 'Patient',
    'DOCTOR_ACCESS_CHANGED',
    patientId,
    `Changed ${doctorName}: ${listed(input.permissions)}`,
    { actorId: patientId },
  );
  if (input.switchOnConsents) applyConsents(store, profile, consentsFor(input.permissions));
  await store.save();
  return { ok: true };
}

export async function removeDoctor(patientId: string, doctorId: string, actorName: string) {
  const { store, doctorName } = await loadGrant(patientId, doctorId);
  store.doctorGrants = [];
  addAuditLog(store, 'patient', actorName, 'DOCTOR_ACCESS_REMOVED', patientId, `Removed ${doctorName}`, {
    actorId: patientId,
  });
  await store.save();
  return { ok: true };
}
