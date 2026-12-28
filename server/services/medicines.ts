import { z } from 'zod';
import { loadForPatient } from '../repositories/records.ts';
import type { MedicineItem } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { dateInTimezone, ISO_DATE, slotFromTime } from '../utils/time.ts';
import type { changeMedicineStateSchema, createMedicineSchema, updateMedicineSchema } from '../validators/medicines.ts';
import { ensurePatientReminders, REMINDER_SETTINGS } from './patientDefaults.ts';

export async function createMedicine(patientId: string, input: z.infer<typeof createMedicineSchema>) {

  const defaultSlotTimes: Record<'morning' | 'afternoon' | 'evening' | 'night', string> = {
    morning: '08:00',
    afternoon: '13:30',
    evening: '18:00',
    night: '21:30',
  };
  const reminderTimes =
    input.reminderTimes.length > 0
      ? Array.from(new Set(input.reminderTimes)).sort()
      : input.slots.length > 0
        ? Array.from(new Set(input.slots.map((s) => defaultSlotTimes[s]))).sort()
        : ['08:00'];
  const slots =
    input.slots.length > 0 ? input.slots : Array.from(new Set(reminderTimes.map(slotFromTime)));

  const store = await loadForPatient(patientId, [...REMINDER_SETTINGS], ['medicines', 'timelineEvents']);
  const rem = ensurePatientReminders(store, patientId);
  const startDate =
    input.startDate && ISO_DATE.test(input.startDate)
      ? input.startDate
      : dateInTimezone(rem.notificationPrefs.timezone || 'Asia/Kolkata');

  const item: MedicineItem = {
    id: makeId('med'),
    patientId,
    ...input,
    startDate,
    slots,
    reminderTimes,
    paused: false,
    discontinued: false,
    active: true,
    createdAt: new Date().toISOString(),
  };
  store.medicines.unshift(item);
  store.timelineEvents.unshift({
    id: makeId('tl'),
    patientId,
    date: item.createdAt,
    category: 'medicine',
    title: `Medicine added: ${item.name} ${item.strength}`.trim(),
    detail: `${item.prescribedDose} · ${item.frequency} (${reminderTimes.join(', ')})`,
    source: item.prescribingDoctor || 'Patient prescription entry',
  });
  await store.save();
  return { medicine: item };
}

export async function updateMedicine(patientId: string, id: string, input: z.infer<typeof updateMedicineSchema>) {
  const store = await loadForPatient(patientId, [['medicines', { _id: id }]]);
  const med = store.medicines.find((m) => m.id === id);
  if (!med) throw new HttpError(404, 'Medicine not found.');

  Object.assign(med, input);
  if (input.reminderTimes && input.reminderTimes.length > 0) {
    med.reminderTimes = Array.from(new Set(input.reminderTimes)).sort();
    med.slots = Array.from(new Set(med.reminderTimes.map(slotFromTime)));
  }
  if (input.discontinued === true) {
    med.active = false;
    med.enabled = false;
    med.paused = false;
  } else if (input.discontinued === false && input.paused !== true) {
    med.active = true;
  }
  if (input.paused === true) {
    med.enabled = false;
  } else if (input.paused === false && !med.discontinued) {
    med.enabled = true;
    med.active = true;
  }

  await store.save();
  return { medicine: med };
}

/** The same rules as a full update, so that pausing always switches the reminders off too. */
export function changeMedicineState(patientId: string, id: string, input: z.infer<typeof changeMedicineStateSchema>) {
  return updateMedicine(patientId, id, input);
}

export async function removeMedicine(patientId: string, id: string) {
  const store = await loadForPatient(patientId, [['medicines', { _id: id }]]);
  const exists = store.medicines.some((m) => m.id === id);
  if (!exists) throw new HttpError(404, 'Medicine not found.');
  store.medicines = store.medicines.filter((m) => !(m.id === id));
  await store.save();
  return { ok: true };
}
