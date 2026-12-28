import { z } from 'zod';
import { loadForPatient } from '../repositories/records.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { dateInTimezone, daysAgo, slotFromTime } from '../utils/time.ts';
import type { recordDoseSchema } from '../validators/medicines.ts';
import { answerTime, keepsSavedAnswer, snoozeEnd } from './answers.ts';
import { ensurePatientReminders, REMINDER_SETTINGS } from './patientDefaults.ts';

export async function recordDose(patientId: string, input: z.infer<typeof recordDoseSchema>) {
  const store = await loadForPatient(patientId, [
    ...REMINDER_SETTINGS,
    ['medicines', { _id: input.medicineId }],
    ['medicationLogs', { medicineId: input.medicineId, date: input.date ?? { $gte: daysAgo(1) } }],
  ]);
  const med = store.medicines.find((m) => m.id === input.medicineId);
  if (!med) throw new HttpError(404, 'Medicine not found.');

  const rem = ensurePatientReminders(store, patientId);
  const dateStr = input.date || dateInTimezone(rem.notificationPrefs.timezone);
  const slot = input.slot || (input.reminderTime ? slotFromTime(input.reminderTime) : 'morning');
  const remTime = input.reminderTime || '';

  // Deduplicate/upsert log per medicine + date + (reminderTime or slot)
  const existingIdx = store.medicationLogs.findIndex(
    (l) =>
      l.patientId === patientId &&
      l.medicineId === med.id &&
      l.date === dateStr &&
      (remTime ? l.reminderTime === remTime : !l.reminderTime && l.slot === slot),
  );

  const at = answerTime(input.answeredAt);
  const saved = store.medicationLogs[existingIdx];
  if (keepsSavedAnswer(saved, input.status, at)) return { log: saved };

  const snoozedUntil =
    input.status === 'delayed' && input.snoozeMinutes
      ? snoozeEnd(at, input.snoozeMinutes)
      : input.snoozedUntil;

  const logEntry = {
    id: existingIdx >= 0 ? store.medicationLogs[existingIdx].id : makeId('mlog'),
    patientId,
    medicineId: med.id,
    medicineName: med.name,
    slot,
    reminderTime: remTime || undefined,
    status: input.status,
    snoozedUntil,
    snoozeMinutes: input.snoozeMinutes,
    loggedAt: new Date().toISOString(),
    ...(input.status === 'pending' ? {} : { answeredAt: at.toISOString() }),
    date: dateStr,
    note: input.note,
  };

  if (existingIdx >= 0) {
    store.medicationLogs[existingIdx] = logEntry;
  } else {
    store.medicationLogs.unshift(logEntry);
  }
  await store.save();
  return { log: logEntry };
}
