import { defineModel, patientRef, requiredText, text } from './shared.ts';

export const DoctorSummary = defineModel(
  'DoctorSummary',
  'doctor_summaries',
  {
    id: requiredText,
    patientId: patientRef,
    createdAt: requiredText,
    extractedFacts: [String],
    aiObservations: [String],
    medicationsList: [String],
    abnormalLabs: [String],
    vitalsSnapshot: [String],
    questionsForDoctor: [String],
    approvedByPatient: { type: Boolean, required: true },
    reviewedByDoctorId: { type: String, ref: 'User' },
    reviewedAt: text,
  },
  [[{ patientId: 1, createdAt: -1 }]],
);

/** A patient's permission for one doctor to open their record. */
export const DoctorGrant = defineModel(
  'DoctorGrant',
  'doctor_grants',
  {
    id: requiredText,
    patientId: patientRef,
    doctorUserId: { type: String, ref: 'User', required: true },
    createdAt: text,
    permissions: { summaries: Boolean, reports: Boolean, vitals: Boolean, medicines: Boolean },
  },
  [[{ patientId: 1, doctorUserId: 1 }, { unique: true }], [{ doctorUserId: 1 }]],
);
