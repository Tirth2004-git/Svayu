import { z } from 'zod';
import { countRecords, findRecords, load } from '../repositories/records.ts';
import type { HospitalRecord } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import type { reviewDoctorSchema } from '../validators/admin.ts';
import { addAuditLog } from './audit.ts';

export async function loadOverview() {
  const [registeredAccounts, foodItems, hospitals, medicineReference, auditLogs] = await Promise.all([
    countRecords('users'),
    countRecords('foodDatabase', { ownerId: { $exists: false } }),
    findRecords('hospitals', {}),
    findRecords('medicineReference', {}),
    // Patient and doctor entries can hold names, medicines and readings, so admins see only admin entries
    findRecords('auditLogs', { actorRole: 'admin' }, 60),
  ]);
  const withStatus = (status: HospitalRecord['verificationStatus']) =>
    hospitals.filter((h) => h.verificationStatus === status).length;
  return {
    metrics: {
      registeredAccounts,
      totalHospitals: hospitals.length,
      verifiedHospitals: withStatus('verified'),
      pendingHospitals: withStatus('pending'),
      foodItems,
      medicineRefs: medicineReference.length,
      districtsCovered: new Set(hospitals.map((h) => h.district)).size,
    },
    hospitals,
    medicineReference,
    auditLogs,
  };
}

export async function listDoctorAccounts() {
  const doctors = await findRecords('users', { role: 'doctor' });
  return {
    doctors: doctors.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      registrationNumber: u.registrationNumber || '',
      status: u.doctorStatus || 'pending',
      createdAt: u.createdAt,
    })),
  };
}

export async function reviewDoctor(id: string, input: z.infer<typeof reviewDoctorSchema>) {
  const store = await load({ users: { where: { _id: id, role: 'doctor' } } }, ['auditLogs']);
  const doctor = store.users[0];
  if (!doctor) throw new HttpError(404, 'Doctor account not found.');
  doctor.doctorStatus = input.status;
  addAuditLog(store, 'admin', 'Admin', 'DOCTOR_ACCOUNT_REVIEW', doctor.id, `Set status to ${input.status}`);
  await store.save();
  return { ok: true, status: doctor.doctorStatus };
}
