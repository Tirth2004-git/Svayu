import type { HospitalRecord } from './types.ts';

/**
 * RFC-4180 compliant CSV parser handling BOM, CRLF/LF, quoted fields,
 * escaped double quotes (""), and commas inside quotes.
 */
export function parseCSV(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function normHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const VALID_TYPES: Record<string, HospitalRecord['type']> = {
  government: 'Government',
  govt: 'Government',
  gov: 'Government',
  public: 'Government',
  civil: 'Government',
  private: 'Private',
  pvt: 'Private',
  multispecialty: 'Multispecialty',
  multispeciality: 'Multispecialty',
  superspecialty: 'Super-specialty',
  superspeciality: 'Super-specialty',
  medicalcollege: 'Medical College',
  college: 'Medical College',
  teaching: 'Medical College',
  chc: 'CHC',
  phc: 'PHC',
};

function mapHospitalType(raw: string): HospitalRecord['type'] {
  const key = raw.toLowerCase().replace(/[^a-z]/g, '');
  return VALID_TYPES[key] || 'Private';
}

function splitList(raw: string, fallback: string[]): string[] {
  if (!raw.trim()) return fallback;
  const parts = raw
    .split(/[;|]|\s*\/\s*|\s*,\s*(?=[A-Za-z])/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? Array.from(new Set(parts)) : fallback;
}

function parseBool(raw: string, fallback: boolean): boolean {
  if (!raw.trim()) return fallback;
  const val = raw.trim().toLowerCase();
  if (['true', 'yes', 'y', '1', '24x7', 'available', 'open'].includes(val)) return true;
  if (['false', 'no', 'n', '0', 'none', 'unavailable'].includes(val)) return false;
  return fallback;
}

function parseVerifyStatus(
  raw: string,
  fallback: HospitalRecord['verificationStatus']
): HospitalRecord['verificationStatus'] {
  const val = raw.trim().toLowerCase();
  if (val === 'verified' || val === 'yes' || val === 'approved') return 'verified';
  if (val === 'unverified' || val === 'rejected') return 'unverified';
  if (val === 'pending') return 'pending';
  return fallback;
}

export interface ParsedHospitalCSVResult {
  valid: Array<Omit<HospitalRecord, 'id'>>;
  errors: Array<{ row: number; reason: string }>;
  totalRows: number;
}

function pick(obj: Record<string, string>, aliases: string[]): string {
  for (const key of aliases) {
    if (obj[key] !== undefined && obj[key] !== '') return obj[key];
  }
  return '';
}

export function extractHospitalsFromCSV(
  csvText: string,
  defaultVerificationStatus: HospitalRecord['verificationStatus'] = 'pending',
  maxRows = 1000
): ParsedHospitalCSVResult {
  const matrix = parseCSV(csvText);
  if (matrix.length < 2) {
    return {
      valid: [],
      errors: [{ row: 1, reason: 'CSV must include a header row and at least one hospital row.' }],
      totalRows: 0,
    };
  }

  const headers = matrix[0].map(normHeader);
  const dataRows = matrix.slice(1, maxRows + 1);
  const valid: Array<Omit<HospitalRecord, 'id'>> = [];
  const errors: Array<{ row: number; reason: string }> = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const cells = dataRows[i];
    const rowNum = i + 2; // 1-indexed including header
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) record[h] = (cells[idx] ?? '').trim();
    });

    const name = pick(record, ['name', 'hospitalname', 'hospital', 'facilityname', 'facility']);
    if (!name || name.length < 2) {
      errors.push({ row: rowNum, reason: 'Missing hospital name.' });
      continue;
    }

    const district = pick(record, ['district', 'city', 'location', 'region']) || 'Ahmedabad';
    const rawType = pick(record, ['type', 'hospitaltype', 'category', 'facilitytype']);
    const type = mapHospitalType(rawType);
    const address = pick(record, ['address', 'fulladdress', 'street']) || `${district}, Gujarat`;
    const phone = pick(record, ['phone', 'contact', 'contactnumber', 'telephone', 'mobile', 'helpline']) || 'N/A';
    const opdTimings =
      pick(record, ['opdtimings', 'timings', 'hours', 'opdhours', 'schedule']) || 'Mon-Sat 9:00 AM - 1:00 PM';
    const emergencyRaw = pick(record, ['emergency', 'emergencyavailable', 'hasemergency', '24x7']);
    const emergencyAvailable = parseBool(emergencyRaw, true);

    const specRaw = pick(record, ['specialties', 'specialities', 'specialty', 'speciality', 'services']);
    const deptRaw = pick(record, ['departments', 'department', 'depts']);
    const specialties = splitList(specRaw || deptRaw, ['General Physician']);
    const departments = splitList(deptRaw || specRaw, specialties);

    const doctorsRaw = pick(record, ['doctors', 'doctor', 'physicians', 'team']);
    const doctors = splitList(doctorsRaw, ['OPD Duty Specialists']);

    // Both or none: a missing position must not look like a real one
    const latText = pick(record, ['lat', 'latitude']);
    const lngText = pick(record, ['lng', 'lon', 'longitude']);
    const [lat, lng] = [Number(latText), Number(lngText)];
    const located = latText !== '' && lngText !== '' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

    const statusRaw = pick(record, ['verificationstatus', 'verified', 'status']);
    // A file cannot verify its own hospitals. Only the admin's choice for this import can.
    const stated = parseVerifyStatus(statusRaw, defaultVerificationStatus);
    const verificationStatus =
      stated === 'verified' && defaultVerificationStatus !== 'verified' ? defaultVerificationStatus : stated;
    const sourceRef = pick(record, ['sourceref', 'source']) || 'Bulk CSV Import';

    valid.push({
      name: name.slice(0, 160),
      type,
      district: district.slice(0, 60),
      address: address.slice(0, 240),
      phone: phone.slice(0, 40),
      opdTimings: opdTimings.slice(0, 120),
      emergencyAvailable,
      departments,
      specialties,
      doctors,
      ...(located ? { lat, lng } : {}),
      verificationStatus,
      verifiedAt: verificationStatus === 'verified' ? new Date().toISOString().slice(0, 10) : undefined,
      sourceRef: sourceRef.slice(0, 120),
    });
  }

  return { valid, errors, totalRows: matrix.length - 1 };
}

/** Quotes a cell when needed, and stops a spreadsheet from running it as a formula. */
function csvCell(value: string): string {
  const phoneOrNumber = /^[+-][\d\s()+.-]*$/.test(value);
  const safe = /^[=@\t\r+-]/.test(value) && !phoneOrNumber ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A table for Excel or Google Sheets. The first character tells Excel that the text is UTF-8. */
export function csvFile(header: string[], rows: Array<Array<string | number | undefined>>): string {
  return `\uFEFF${[header, ...rows].map((row) => row.map((cell) => csvCell(String(cell ?? ''))).join(',')).join('\r\n')}\r\n`;
}

/** The same columns as the import, so an exported file can be edited and imported again. */
export function hospitalsToCSV(hospitals: HospitalRecord[]): string {
  const rows = hospitals.map((h) =>
    [
      h.name,
      h.type,
      h.district,
      h.address,
      h.phone,
      h.opdTimings,
      h.emergencyAvailable ? 'yes' : 'no',
      h.specialties.join('; '),
      h.departments.join('; '),
      h.doctors.join('; '),
      h.lat === undefined ? '' : String(h.lat),
      h.lng === undefined ? '' : String(h.lng),
      h.verificationStatus,
    ]
      .map(csvCell)
      .join(','),
  );
  return `\uFEFF${[SAMPLE_HOSPITAL_CSV.split('\n')[0], ...rows].join('\r\n')}\r\n`;
}

export const SAMPLE_HOSPITAL_CSV = `name,type,district,address,phone,opdTimings,emergencyAvailable,specialties,departments,doctors,lat,lng,verificationStatus
"Civil Hospital, Bhavnagar",Government,Bhavnagar,"Sir Takhtsinhji Hospital Campus, Bhavnagar 364001",0278-2423250,Mon-Sat 9:00 AM - 1:00 PM,yes,"General Physician; Orthopedic; Cardiologist","General Medicine; Orthopedics; Cardiology","OPD Duty Specialists",21.7645,72.1519,pending
"Shree Krishna Hospital",Medical College,Anand,"Gokal Nagar, Karamsad, Anand 388325",02692-228411,Mon-Sat 8:30 AM - 4:00 PM,yes,"Pediatrician; Gynecologist; Surgeon; Neurologist","Pediatrics; Gynecology; Surgery; Neurology","Medical College OPD Team",22.5488,72.8936,verified
"Zydus Hospitals Anand",Multispecialty,Anand,"Lambhvel Road, Anand 388001",02692-254000,Mon-Sat 9:00 AM - 6:00 PM,yes,"Cardiologist; Nephrologist; Pulmonologist","Cardiology; Nephrology; Pulmonology","Duty Specialists",22.5645,72.9289,pending
`;
