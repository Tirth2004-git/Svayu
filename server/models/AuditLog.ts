import { defineModel, EXPIRES, requiredText, text } from './shared.ts';

export const AuditLog = defineModel(
  'AuditLog',
  'audit_logs',
  {
    id: requiredText,
    timestamp: requiredText,
    actorRole: { type: String, enum: ['patient', 'doctor', 'admin', 'family_member', 'caregiver', 'system'], required: true },
    actorName: text,
    action: requiredText,
    target: text,
    detail: text,
    actorId: text,
    patientId: { type: String, ref: 'Patient' },
    outcome: { type: String, enum: ['allowed', 'refused'] },
    requestId: text,
  },
  [[{ timestamp: -1 }], [{ target: 1, actorRole: 1, timestamp: -1 }], [{ actorId: 1 }], EXPIRES],
);
