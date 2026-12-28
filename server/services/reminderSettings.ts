import { z } from 'zod';
import { loadForPatient } from '../repositories/records.ts';
import type { NotificationPreferences } from '../types.ts';
import type { updateReminderSettingsSchema } from '../validators/reminders.ts';
import { ensurePatientReminders, REMINDER_SETTINGS } from './patientDefaults.ts';

export async function updateReminderSettings(patientId: string, input: z.infer<typeof updateReminderSettingsSchema>) {
  const store = await loadForPatient(patientId, [...REMINDER_SETTINGS]);
  ensurePatientReminders(store, patientId);
  const next: NotificationPreferences = {
    ...store.notificationPrefs[patientId],
    ...input,
    updatedAt: new Date().toISOString(),
  };
  store.notificationPrefs[patientId] = next;
  await store.save();
  return { notificationPrefs: next };
}
