import type { AuditLog, DoctorGrant, DoctorPermissions, PatientProfile, StoreData } from '../types.ts';
import { addAuditLog } from './audit.ts';

/** What each switch is called in the history. */
const CONSENTS = {
  doctorAccessConsent: 'Authorized doctor view',
  shareSummariesConsent: 'Approved health summaries',
  shareReportsConsent: 'Medical reports',
  shareVitalsConsent: 'Health vitals',
  shareMedicinesConsent: 'Medicine history',
};
export type ConsentKey = keyof typeof CONSENTS;
export const CONSENT_KEYS = Object.keys(CONSENTS) as ConsentKey[];

const NEEDED: Record<keyof DoctorPermissions, ConsentKey> = {
  summaries: 'shareSummariesConsent',
  reports: 'shareReportsConsent',
  vitals: 'shareVitalsConsent',
  medicines: 'shareMedicinesConsent',
};
export const PERMISSIONS = Object.keys(NEEDED) as Array<keyof DoctorPermissions>;

/**
 * Before there were five switches, "share reports" also covered summaries, and doctor access also showed
 * vitals and medicines. A profile from then keeps exactly what its owner had chosen.
 */
export function consentsOf(profile: PatientProfile): Record<ConsentKey, boolean> {
  const { doctorAccessConsent, shareReportsConsent } = profile;
  return {
    doctorAccessConsent,
    shareReportsConsent,
    shareSummariesConsent: profile.shareSummariesConsent ?? shareReportsConsent,
    shareVitalsConsent: profile.shareVitalsConsent ?? doctorAccessConsent,
    shareMedicinesConsent: profile.shareMedicinesConsent ?? doctorAccessConsent,
  };
}

/** A permission given before there was a choice covers everything, as it did then. */
export const permissionsOf = (grant: DoctorGrant): DoctorPermissions =>
  grant.permissions ?? { summaries: true, reports: true, vitals: true, medicines: true };

/** What one doctor may open now: only what is allowed in general and to this doctor. */
export function allowedTo(profile: PatientProfile, grant: DoctorGrant): DoctorPermissions {
  const consents = consentsOf(profile);
  const given = permissionsOf(grant);
  return Object.fromEntries(
    PERMISSIONS.map((p) => [p, consents.doctorAccessConsent && consents[NEEDED[p]] && given[p]]),
  ) as unknown as DoctorPermissions;
}

/** Changes switches on a loaded profile, with the time and one history entry for each real change. */
export function applyConsents(
  store: Pick<StoreData, 'auditLogs'>,
  profile: PatientProfile,
  changes: Partial<Record<ConsentKey, boolean>>,
): void {
  const now = consentsOf(profile);
  Object.assign(profile, now); // So that changing one switch never moves another
  for (const key of CONSENT_KEYS) {
    const next = changes[key];
    if (next === undefined || next === now[key]) continue;
    profile[key] = next;
    profile.consentChangedAt = { ...profile.consentChangedAt, [key]: new Date().toISOString() };
    addAuditLog(store, 'patient', profile.fullName || 'Patient', next ? 'CONSENT_GIVEN' : 'CONSENT_WITHDRAWN', profile.id, CONSENTS[key], {
      actorId: profile.id,
    });
  }
}

/** The switches that must be on for a doctor to see these records. */
export const consentsFor = (permissions: DoctorPermissions): Partial<Record<ConsentKey, boolean>> => ({
  doctorAccessConsent: true,
  ...Object.fromEntries(PERMISSIONS.filter((p) => permissions[p]).map((p) => [NEEDED[p], true])),
});

/** What the patient sees in the privacy history. */
export const HISTORY_ACTIONS: AuditLog['action'][] = [
  'CONSENT_GIVEN',
  'CONSENT_WITHDRAWN',
  'DOCTOR_ACCESS_GRANTED',
  'DOCTOR_ACCESS_CHANGED',
  'DOCTOR_ACCESS_REMOVED',
  'DOCTOR_READ',
  'DOCTOR_FILE_OPEN',
  'DATA_EXPORTED',
];
