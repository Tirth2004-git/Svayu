import { z } from 'zod';
import { foodsFor, loadForPatient } from '../repositories/records.ts';
import type { NutritionPreferences } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { dateInTimezone } from '../utils/time.ts';
import type { logFoodSchema, updatePreferencesSchema } from '../validators/nutrition.ts';
import { ensureNutritionPrefs, ensurePatientReminders, REMINDER_SETTINGS } from './patientDefaults.ts';

export async function foodStats(patientId: string) {
  const foods = await foodsFor(patientId);
  const sources: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  for (const f of foods) {
    sources[f.source] = (sources[f.source] || 0) + 1;
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
  }
  return {
    totalFoods: foods.length,
    categoriesCount: Object.keys(byCategory).length,
    sources,
    byCategory,
  };
}

export async function getPreferences(patientId: string) {
  const store = await loadForPatient(patientId, ['nutritionPrefs']);
  const prefs = ensureNutritionPrefs(store, patientId);
  return { preferences: prefs };
}

export async function updatePreferences(patientId: string, input: z.infer<typeof updatePreferencesSchema>) {
  const store = await loadForPatient(patientId, ['nutritionPrefs']);
  const current = ensureNutritionPrefs(store, patientId);
  const updated: NutritionPreferences = {
    ...current,
    ...(input.favouriteFoodIds !== undefined
      ? { favouriteFoodIds: Array.from(new Set(input.favouriteFoodIds)) }
      : {}),
    ...(input.dislikedFoods !== undefined
      ? { dislikedFoods: input.dislikedFoods.map((s) => s.trim()).filter(Boolean) }
      : {}),
    ...(input.preferredFoods !== undefined
      ? { preferredFoods: input.preferredFoods.map((s) => s.trim()).filter(Boolean) }
      : {}),
    ...(input.dailyBudgetInr !== undefined ? { dailyBudgetInr: Math.round(input.dailyBudgetInr) } : {}),
    ...(input.mealsPerDay !== undefined ? { mealsPerDay: input.mealsPerDay } : {}),
    updatedAt: new Date().toISOString(),
  };
  store.nutritionPrefs[patientId] = updated;
  await store.save();
  return { preferences: updated };
}

export async function logFood(patientId: string, input: z.infer<typeof logFoodSchema>) {
  const store = await loadForPatient(patientId, [...REMINDER_SETTINGS], ['foodLogs']);
  const rem = ensurePatientReminders(store, patientId);
  const tz = rem.notificationPrefs.timezone || 'Asia/Kolkata';
  const localDate = input.date || dateInTimezone(tz);
  const log = {
    id: makeId('flog'),
    patientId,
    ...input,
    date: localDate,
    createdAt: new Date().toISOString(),
  };
  store.foodLogs.unshift(log);
  await store.save();
  return { log };
}

export async function removeFoodLog(patientId: string, id: string) {
  const store = await loadForPatient(patientId, [['foodLogs', { _id: id }]]);
  const idx = store.foodLogs.findIndex((l) => l.id === id);
  if (idx === -1) throw new HttpError(404, 'Food log entry not found.');
  store.foodLogs.splice(idx, 1);
  await store.save();
  return { ok: true };
}
