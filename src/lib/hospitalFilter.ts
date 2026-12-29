import type { HospitalRecord } from '../types';

export interface HospitalFilter {
  search: string;
  district: string;
  type: string;
  status: string;
}

export const NO_FILTER: HospitalFilter = { search: '', district: '', type: '', status: '' };

/** An empty choice means all. Every word of the search has to be in the hospital's name. */
export function filterHospitals(hospitals: HospitalRecord[], { search, district, type, status }: HospitalFilter): HospitalRecord[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return hospitals.filter(
    (h) =>
      (!district || h.district === district) &&
      (!type || h.type === type) &&
      (!status || h.verificationStatus === status) &&
      words.every((word) => h.name.toLowerCase().includes(word)),
  );
}
