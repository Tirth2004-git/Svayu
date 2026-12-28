import { z } from 'zod';
import { loadForPatient } from '../repositories/records.ts';
import type { StoreData, WaterReminderConfig } from '../types.ts';
import { makeId } from '../utils/ids.ts';
import { dateInTimezone, daysAgo } from '../utils/time.ts';
import type { recordWaterSchema, updateWaterSettingsSchema } from '../validators/reminders.ts';
import { answerTime, keepsSavedAnswer, snoozeEnd } from './answers.ts';
import { ensurePatientReminders, REMINDER_SETTINGS } from './patientDefaults.ts';

export async function updateWaterSettings(patientId: string, input: z.infer<typeof updateWaterSettingsSchema>) {
  const store = await loadForPatient(patientId, [...REMINDER_SETTINGS]);
  ensurePatientReminders(store, patientId);
  const cfg: WaterReminderConfig = {
    ...store.waterConfigs[patientId],
    ...input,
    updatedAt: new Date().toISOString(),
  };
  store.waterConfigs[patientId] = cfg;
  await store.save();
  return { waterConfig: cfg };
}

/** Each finished glass has one matching entry in the food log, named after it, so it is never counted twice. */
export function mirrorWater(
  store: Pick<StoreData, 'foodLogs'>,
  log: { id: string; patientId: string; date: string },
  foodName: string,
  wasCompleted: boolean,
  isCompleted: boolean,
): void {
  const id = `flog-${log.id}`;
  if (!isCompleted) {
    store.foodLogs = store.foodLogs.filter((f) => f.id !== id);
  } else if (!wasCompleted) {
    store.foodLogs.unshift({
      id,
      patientId: log.patientId,
      date: log.date,
      mealType: 'water',
      foodName,
      serving: '1 glass',
      calories: 0,
      carbsG: 0,
      proteinG: 0,
      fatG: 0,
      fiberG: 0,
      isPhotoEstimate: false,
      confirmedByUser: true,
      createdAt: new Date().toISOString(),
    });
  }
}

export async function recordWater(patientId: string, input: z.infer<typeof recordWaterSchema>) {
  const store = await loadForPatient(
    patientId,
    [
      ...REMINDER_SETTINGS,
      ['waterLogs', { scheduledTime: input.scheduledTime, date: input.date ?? { $gte: daysAgo(1) } }],
      ['foodLogs', { mealType: 'water', date: input.date ?? { $gte: daysAgo(1) } }],
    ],
  );
  const rem = ensurePatientReminders(store, patientId);
  const dateStr = input.date || dateInTimezone(rem.notificationPrefs.timezone);

  const existingIdx = store.waterLogs.findIndex(
    (l) => l.date === dateStr && l.scheduledTime === input.scheduledTime,
  );
  const wasAlreadyCompleted = existingIdx >= 0 && store.waterLogs[existingIdx].status === 'completed';

  const at = answerTime(input.answeredAt);
  const saved = store.waterLogs[existingIdx];
  if (keepsSavedAnswer(saved, input.status, at)) return { log: saved };

  const entry = {
    id: existingIdx >= 0 ? store.waterLogs[existingIdx].id : makeId('wlog'),
    patientId,
    date: dateStr,
    scheduledTime: input.scheduledTime,
    status: input.status,
    snoozedUntil:
      input.status === 'snoozed' && input.snoozeMinutes
        ? snoozeEnd(at, input.snoozeMinutes)
        : undefined,
    snoozeMinutes: input.snoozeMinutes,
    loggedAt: new Date().toISOString(),
    answeredAt: at.toISOString(),
  };
  if (existingIdx >= 0) {
    store.waterLogs[existingIdx] = entry;
  } else {
    store.waterLogs.unshift(entry);
  }

  mirrorWater(
    store,
    entry,
    `Water (${rem.waterConfig.glassMl} ml)`,
    wasAlreadyCompleted,
    input.status === 'completed',
  );

  await store.save();
  return { log: entry };
}
