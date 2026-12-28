import { z } from 'zod';
import { loadForPatient } from '../repositories/records.ts';
import type { DietReminderLog, DietReminderSchedule } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { dateInTimezone, daysAgo, HHMM } from '../utils/time.ts';
import type { applyPlanDaySchema } from '../validators/nutrition.ts';
import type { applySuggestionsSchema, recordDietAnswerSchema, updateDietReminderSchema } from '../validators/reminders.ts';
import { answerTime, keepsSavedAnswer, snoozeEnd } from './answers.ts';
import { ensurePatientReminders, REMINDER_SETTINGS } from './patientDefaults.ts';
import { mirrorWater } from './water.ts';

export async function updateDietReminder(patientId: string, id: string, input: z.infer<typeof updateDietReminderSchema>) {
  const store = await loadForPatient(patientId, [...REMINDER_SETTINGS]);
  ensurePatientReminders(store, patientId);
  const item = store.dietReminders.find((d) => d.id === id);
  if (!item) throw new HttpError(404, 'Diet reminder not found.');
  Object.assign(item, input, { updatedAt: new Date().toISOString() });
  await store.save();
  return { reminder: item };
}

export async function syncDietPlan(patientId: string) {
  const store = await loadForPatient(patientId, [...REMINDER_SETTINGS, ['dietPlans', 1]]);
  const rem = ensurePatientReminders(store, patientId);
  const latestPlan = store.dietPlans.find((d) => d.patientId === patientId);
  if (!latestPlan) {
    throw new HttpError(404, 'No AI diet plan found yet. Generate a Weekly Diet Plan under Food & Diet first.');
  }
  const day = latestPlan.weeks?.[0]?.days?.[0] || latestPlan.days?.[0];
  if (!day) {
    throw new HttpError(400, 'Latest diet plan has no daily meals to sync.');
  }

  let updatedCount = 0;
  const now = new Date().toISOString();
  for (const r of store.dietReminders) {
    if (r.patientId !== patientId) continue;
    if (r.mealType === 'breakfast' && day.breakfast) {
      r.recommendedFood = day.breakfast;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    } else if (r.mealType === 'lunch' && day.lunch) {
      r.recommendedFood = day.lunch;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    } else if (r.mealType === 'mid_morning' && day.morningSnack && day.morningSnack !== '—') {
      r.recommendedFood = day.morningSnack;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    } else if (r.mealType === 'evening_snack' && day.snack) {
      r.recommendedFood = day.snack;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    } else if (r.mealType === 'dinner' && day.dinner) {
      r.recommendedFood = day.dinner;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    }
  }
  await store.save();
  return {
    updatedCount,
    dietReminders: store.dietReminders,
    planLabel: `${latestPlan.goal} · ${latestPlan.condition} (${day.day})`,
  };
}

export async function applySuggestions(patientId: string, input: z.infer<typeof applySuggestionsSchema>) {
  const store = await loadForPatient(patientId, [...REMINDER_SETTINGS]);
  ensurePatientReminders(store, patientId);

  const nowIso = new Date().toISOString();
  let updatedCount = 0;
  for (const meal of input.meals) {
    const target = store.dietReminders.find((d) => d.mealType === meal.mealType);
    if (target) {
      target.recommendedFood = meal.foodName.trim();
      if (meal.suggestedTime) target.time = meal.suggestedTime;
      target.enabled = meal.enabled ?? true;
      target.useDietPlanFood = true;
      target.updatedAt = nowIso;
      updatedCount += 1;
    }
  }
  await store.save();
  return {
    updatedCount,
    dietReminders: store.dietReminders,
  };
}

export async function recordDietAnswer(patientId: string, input: z.infer<typeof recordDietAnswerSchema>) {
  const store = await loadForPatient(
    patientId,
    [
      ...REMINDER_SETTINGS,
      ['dietReminderLogs', { reminderId: input.reminderId, date: input.date ?? { $gte: daysAgo(1) } }],
      ['foodLogs', { mealType: 'water', date: input.date ?? { $gte: daysAgo(1) } }],
    ],
  );
  const rem = ensurePatientReminders(store, patientId);
  const schedule = store.dietReminders.find((d) => d.id === input.reminderId);
  if (!schedule) throw new HttpError(404, 'Diet reminder schedule not found.');

  const dateStr = input.date || dateInTimezone(rem.notificationPrefs.timezone);
  const existingIdx = store.dietReminderLogs.findIndex((l) => l.reminderId === schedule.id && l.date === dateStr);

  const at = answerTime(input.answeredAt);
  const saved = store.dietReminderLogs[existingIdx];
  if (keepsSavedAnswer(saved, input.status, at)) return { log: saved };
  const wasCompleted = saved?.status === 'completed';

  const snoozedUntil =
    input.status === 'snoozed' && input.snoozeMinutes
      ? snoozeEnd(at, input.snoozeMinutes)
      : input.snoozedUntil;

  const entry: DietReminderLog = {
    id: existingIdx >= 0 ? store.dietReminderLogs[existingIdx].id : makeId('dlog'),
    patientId,
    reminderId: schedule.id,
    mealType: schedule.mealType,
    label: schedule.label,
    reminderTime: schedule.time,
    date: dateStr,
    status: input.status,
    snoozedUntil,
    snoozeMinutes: input.snoozeMinutes,
    note: input.note,
    loggedAt: new Date().toISOString(),
    ...(input.status === 'pending' ? {} : { answeredAt: at.toISOString() }),
  };

  if (existingIdx >= 0) {
    store.dietReminderLogs[existingIdx] = entry;
  } else {
    store.dietReminderLogs.unshift(entry);
  }

  if (schedule.mealType === 'early_water') {
    mirrorWater(store, entry, 'Early Morning Water (250 ml)', wasCompleted, input.status === 'completed');
  }

  await store.save();
  return { log: entry };
}

export async function applyPlanDay(patientId: string, id: string, input: z.infer<typeof applyPlanDaySchema>) {

  const store = await loadForPatient(patientId, [...REMINDER_SETTINGS, ['dietPlans', { _id: id }]]);
  const plan = store.dietPlans.find((p) => p.id === id);
  if (!plan) throw new HttpError(404, 'Diet plan not found.');

  const week = plan.weeks?.[input.weekNumber - 1] || plan.weeks?.[0];
  const day = week?.days?.[input.dayIndex] || plan.days?.[input.dayIndex];
  if (!day) throw new HttpError(404, 'Selected day not found in plan.');

  ensurePatientReminders(store, patientId);
  const mappings: Array<{ mealType: DietReminderSchedule['mealType']; food: string; time: string }> = [
    { mealType: 'breakfast', food: day.breakfast, time: day.mealTimings?.breakfast || '08:00' },
    { mealType: 'mid_morning', food: day.morningSnack || '', time: day.mealTimings?.morningSnack || '11:00' },
    { mealType: 'lunch', food: day.lunch, time: day.mealTimings?.lunch || '13:30' },
    { mealType: 'evening_snack', food: day.snack, time: day.mealTimings?.snack || '17:00' },
    { mealType: 'dinner', food: day.dinner, time: day.mealTimings?.dinner || '20:00' },
  ];

  let applied = 0;
  for (const m of mappings) {
    if (!m.food || m.food === '—') continue;
    const target = store.dietReminders.find((r) => r.mealType === m.mealType);
    if (target) {
      target.recommendedFood = m.food;
      target.time = HHMM.test(m.time) ? m.time : target.time;
      target.enabled = true;
      target.updatedAt = new Date().toISOString();
      applied += 1;
    }
  }
  await store.save();

  return {
    applied,
    day: day.day,
    dietReminders: store.dietReminders,
  };
}
