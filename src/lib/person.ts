import type { PatientProfile } from '../types';

/** "Age 41 · female · Surat", without anything that was not entered. */
export function aboutPerson({ age, sex, district }: Pick<PatientProfile, 'age' | 'sex' | 'district'>): string {
  const parts = [age > 0 ? `Age ${age}` : '', sex === 'prefer_not_to_say' ? '' : sex, district];
  return parts.filter(Boolean).join(' · ') || 'Age and gender not entered';
}
