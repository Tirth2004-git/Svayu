import { z } from 'zod';
import { loadForPatient } from '../repositories/records.ts';
import type { StoreData, VitalRecord, VitalType } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { pastMoment } from '../validators/common.ts';
import { addAuditLog } from './audit.ts';
import { readingAlert } from './emergency.ts';
import { ensureProfile } from './patientDefaults.ts';

/**
 * The widest values that are accepted. They only catch typing mistakes such as 1200 for 120, and are not
 * normal ranges or medical advice. Older readings outside them are kept and shown.
 */
const LIMITS: Record<VitalType, [min: number, max: number]> = {
  heart_rate: [20, 300],
  blood_pressure: [40, 300],
  temperature: [25, 45],
  blood_glucose: [10, 1500],
  weight: [1, 350],
  height: [30, 250],
  bmi: [5, 200],
  spo2: [30, 100],
};
const LOWER_PRESSURE: [min: number, max: number] = [20, 200];

function limitsFor(type: VitalType, unit: string): [min: number, max: number] {
  if (type === 'temperature' && /f/i.test(unit)) return [77, 113];
  if (type === 'blood_glucose' && /mmol/i.test(unit)) return [0.5, 85];
  return LIMITS[type];
}

/** The limit that was broken, or a general message. */
export function vitalProblem(error: z.ZodError): string {
  return error.issues.find((i) => i.code === 'custom' && i.path[0] !== 'measuredAt')?.message ?? 'Please enter a valid measurement value.';
}

export const vitalSchema = z.object({
  type: z.enum(['heart_rate', 'blood_pressure', 'temperature', 'blood_glucose', 'weight', 'height', 'bmi', 'spo2']),
  value: z.number().finite().positive(),
  valueSecondary: z.number().finite().positive().optional(),
  unit: z.string().max(24),
  measuredAt: pastMoment.optional(),
  source: z.enum(['self_reported', 'doctor_entered', 'device']).default('self_reported'),
  deviceName: z.string().max(120).optional(),
  context: z.string().max(100).optional(),
  notes: z.string().max(300).optional(),
}).superRefine((v, ctx) => {
  const check = (value: number, [min, max]: [number, number], path: string) => {
    if (value >= min && value <= max) return;
    const message = `Please check the value. It should be between ${min} and ${max} ${v.unit}.`;
    ctx.addIssue({ code: 'custom', path: [path], message });
  };
  check(v.value, limitsFor(v.type, v.unit), 'value');
  if (v.type !== 'blood_pressure') return;
  if (v.valueSecondary === undefined) {
    ctx.addIssue({ code: 'custom', path: ['valueSecondary'], message: 'Please enter both blood pressure numbers.' });
  } else {
    check(v.valueSecondary, LOWER_PRESSURE, 'valueSecondary');
    if (v.valueSecondary >= v.value) {
      ctx.addIssue({
        code: 'custom',
        path: ['valueSecondary'],
        message: 'The upper blood pressure number must be higher than the lower one.',
      });
    }
  }
});

// Shared by patient entry and doctor entry. The caller saves. `enteredBy` always comes from the signed-in account.
export function recordVital(
  store: Pick<StoreData, 'patientProfiles' | 'vitals' | 'timelineEvents' | 'auditLogs'>,
  patientId: string,
  input: z.infer<typeof vitalSchema>,
  enteredBy: string,
) {
  const profile = ensureProfile(store, patientId);

  const measuredAt = input.measuredAt || new Date().toISOString();
  const record: VitalRecord = {
    id: makeId('vit'),
    patientId,
    type: input.type as VitalType,
    value: input.value,
    valueSecondary: input.valueSecondary,
    unit: input.unit,
    measuredAt,
    source: input.source,
    enteredBy,
    deviceName: input.deviceName,
    context: input.context,
    notes: input.notes,
    createdAt: new Date().toISOString(),
  };

  store.vitals.unshift(record);

  // Update height/weight & auto-calculate BMI record cleanly without overwriting history
  let autoBmi: VitalRecord | null = null;
  if (record.type === 'height') profile.heightCm = record.value;
  if (record.type === 'weight') profile.weightKg = record.value;
  if ((record.type === 'height' || record.type === 'weight') && profile.heightCm && profile.weightKg) {
    const hMeters = profile.heightCm / 100;
    const bmiVal = Number((profile.weightKg / (hMeters * hMeters)).toFixed(1));
    autoBmi = {
      id: makeId('vit'),
      patientId,
      type: 'bmi',
      value: bmiVal,
      unit: 'kg/m²',
      measuredAt,
      source: record.source,
      enteredBy: 'Auto-calculated from Height & Weight',
      context: `H: ${profile.heightCm} cm, W: ${profile.weightKg} kg`,
      createdAt: new Date().toISOString(),
    };
    store.vitals.unshift(autoBmi);
  }

  const labelMap: Record<VitalType, string> = {
    heart_rate: 'Heart Rate',
    blood_pressure: 'Blood Pressure',
    temperature: 'Temperature',
    blood_glucose: 'Blood Glucose',
    weight: 'Weight',
    height: 'Height',
    bmi: 'BMI',
    spo2: 'SpO2',
  };
  const valStr =
    record.type === 'blood_pressure' && record.valueSecondary
      ? `${record.value}/${record.valueSecondary} ${record.unit}`
      : `${record.value} ${record.unit}`;

  store.timelineEvents.unshift({
    id: makeId('tl'),
    patientId,
    date: measuredAt,
    category: 'vital',
    title: `${labelMap[record.type]}: ${valStr}`,
    detail: `Source: ${record.source === 'doctor_entered' ? 'Doctor entered' : record.source === 'device' ? 'Device' : 'Self-reported'}${record.context ? ` · ${record.context}` : ''}`,
    source: record.enteredBy,
  });

  if (record.source === 'doctor_entered') {
    addAuditLog(
      store,
      'doctor',
      record.enteredBy,
      'DOCTOR_VITAL_ENTRY',
      patientId,
      `Added a ${labelMap[record.type]} reading`,
    );
  }

  return { vital: record, autoBmi, profile };
}

export async function addOwnVital(patientId: string, input: z.infer<typeof vitalSchema>) {
  if (input.source === 'doctor_entered') {
    throw new HttpError(403, 'Only a signed-in doctor can add a doctor-entered reading.');
  }
  const store = await loadForPatient(patientId, ['patientProfiles'], ['vitals', 'timelineEvents', 'auditLogs']);
  const enteredBy = ensureProfile(store, patientId).fullName || 'Patient (self-reported)';
  const recorded = recordVital(store, patientId, input, enteredBy);
  await store.save();
  return { ...recorded, alert: readingAlert(recorded.vital) };
}

export async function removeVital(patientId: string, id: string) {
  const store = await loadForPatient(patientId, [['vitals', { _id: id }]], ['auditLogs']);
  const existing = store.vitals.find((v) => v.id === id);
  if (!existing) throw new HttpError(404, 'Reading not found.');
  store.vitals = store.vitals.filter((v) => v.id !== id);
  addAuditLog(store, 'patient', 'Patient', 'VITAL_DELETE', patientId, `Removed ${existing.type} reading`);
  await store.save();
  return { ok: true };
}
