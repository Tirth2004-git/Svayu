import { z } from 'zod';
import { foodsFor, loadForPatient } from '../repositories/records.ts';
import type { DietPlan, DietPlanDay } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { round1 } from '../utils/numbers.ts';
import type { createManualPlanSchema, updatePlanSchema } from '../validators/nutrition.ts';

export async function createManualPlan(patientId: string, input: z.infer<typeof createManualPlanSchema>) {

  const store = await loadForPatient(patientId, [], ['dietPlans']);
  const foods = await foodsFor(patientId);
  const dbMap = new Map(foods.map((f) => [f.id, f]));

  const computeSlot = (entries: Array<{ foodId: string; grams: number }>) => {
    const names: string[] = [];
    let cal = 0,
      pro = 0,
      carb = 0,
      fat = 0,
      fib = 0,
      ca = 0,
      fe = 0,
      vc = 0;
    for (const e of entries) {
      const f = dbMap.get(e.foodId);
      if (!f) throw new HttpError(400, 'One of the chosen foods is no longer in the food list. Please choose it again.');
      const factor = e.grams / 100;
      names.push(`${f.name} (${round1(e.grams)}g)`);
      cal += f.calories * factor;
      pro += f.proteinG * factor;
      carb += f.carbsG * factor;
      fat += f.fatG * factor;
      fib += f.fiberG * factor;
      ca += (f.calciumMg || 0) * factor;
      fe += (f.ironMg || 0) * factor;
      vc += (f.vitaminCMg || 0) * factor;
    }
    return {
      text: names.join(' + ') || '—',
      names: entries.map((e) => dbMap.get(e.foodId)?.name).filter(Boolean) as string[],
      cal,
      pro,
      carb,
      fat,
      fib,
      ca,
      fe,
      vc,
    };
  };

  const builtDays: DietPlanDay[] = input.days.map((d) => {
    const bf = computeSlot(d.meals.breakfast);
    const ms = computeSlot(d.meals.morningSnack);
    const ln = computeSlot(d.meals.lunch);
    const sn = computeSlot(d.meals.snack);
    const dn = computeSlot(d.meals.dinner);
    const keyFoods = Array.from(new Set([...bf.names, ...ms.names, ...ln.names, ...sn.names, ...dn.names])).slice(
      0,
      8,
    );
    return {
      day: d.day,
      breakfast: bf.text,
      morningSnack: ms.text,
      lunch: ln.text,
      snack: sn.text,
      dinner: dn.text,
      mealTimings: {
        breakfast: d.mealTimings?.breakfast || '08:00',
        morningSnack: d.mealTimings?.morningSnack || '11:00',
        lunch: d.mealTimings?.lunch || '13:30',
        snack: d.mealTimings?.snack || '17:00',
        dinner: d.mealTimings?.dinner || '20:00',
      },
      totalCalories: Math.round(bf.cal + ms.cal + ln.cal + sn.cal + dn.cal),
      proteinG: round1(bf.pro + ms.pro + ln.pro + sn.pro + dn.pro),
      carbsG: round1(bf.carb + ms.carb + ln.carb + sn.carb + dn.carb),
      fatG: round1(bf.fat + ms.fat + ln.fat + sn.fat + dn.fat),
      fiberG: round1(bf.fib + ms.fib + ln.fib + sn.fib + dn.fib),
      calciumMg: round1(bf.ca + ms.ca + ln.ca + sn.ca + dn.ca),
      ironMg: round1(bf.fe + ms.fe + ln.fe + sn.fe + dn.fe),
      vitaminCMg: round1(bf.vc + ms.vc + ln.vc + sn.vc + dn.vc),
      keyFoods,
    };
  });

  const denom = builtDays.length || 1;
  const avgCal = Math.round(builtDays.reduce((s, d) => s + d.totalCalories, 0) / denom);
  const avgPro = Math.round(builtDays.reduce((s, d) => s + (d.proteinG || 0), 0) / denom);
  const avgCarb = Math.round(builtDays.reduce((s, d) => s + (d.carbsG || 0), 0) / denom);
  const avgFat = Math.round(builtDays.reduce((s, d) => s + (d.fatG || 0), 0) / denom);
  const avgFib = Math.round(builtDays.reduce((s, d) => s + (d.fiberG || 0), 0) / denom);

  const conditions = input.conditions.filter((c) => c && c.toLowerCase() !== 'none');
  const record: DietPlan = {
    id: makeId('diet'),
    patientId,
    createdAt: new Date().toISOString(),
    sourceType: 'manual',
    title: input.title,
    goal: input.goal,
    condition: conditions.length > 0 ? conditions.join(', ') : 'None',
    conditions,
    dietType: input.dietType,
    weeksCount: 1,
    dailyCalories: avgCal,
    proteinTargetG: avgPro,
    carbsTargetG: avgCarb,
    fatTargetG: avgFat,
    fiberTargetG: avgFib,
    focusNutrients: ['Verified IFCT/Gopalan DB calculation'],
    notes:
      input.notes.trim() ||
      'Created manually by you. Nutrition values are calculated strictly from Svayu’s verified Indian Food Database (IFCT 2017 & Gopalan 2004). Confirm therapeutic diets with your doctor or registered dietitian.',
    days: builtDays,
    weeks: [
      {
        weekNumber: 1,
        theme: input.title,
        targetFocus: 'Self-planned weekly timetable (exact database values)',
        days: builtDays,
      },
    ],
    groundedFoodCount: foods.length,
  };

  store.dietPlans.unshift(record);
  await store.save();
  return { plan: record };
}

export async function updatePlan(patientId: string, id: string, input: z.infer<typeof updatePlanSchema>) {

  const store = await loadForPatient(patientId, [['dietPlans', { _id: id }]]);
  const plan = store.dietPlans.find((p) => p.id === id);
  if (!plan) throw new HttpError(404, 'Diet plan not found.');

  if (input.title) plan.title = input.title;
  if (input.dayIndex !== undefined && input.mealSlot && input.mealText !== undefined) {
    const weekIdx = Math.max(0, (input.weekNumber || 1) - 1);
    const targetWeek = plan.weeks?.[weekIdx];
    if (targetWeek?.days?.[input.dayIndex]) {
      targetWeek.days[input.dayIndex][input.mealSlot] = input.mealText;
    }
    if (weekIdx === 0 && plan.days?.[input.dayIndex]) {
      plan.days[input.dayIndex][input.mealSlot] = input.mealText;
    }
  }

  await store.save();
  return { plan };
}

export async function removePlan(patientId: string, id: string) {
  const store = await loadForPatient(patientId, [['dietPlans', { _id: id }]]);
  const before = store.dietPlans.length;
  store.dietPlans = store.dietPlans.filter((p) => !(p.id === id));
  if (store.dietPlans.length === before) throw new HttpError(404, 'Diet plan not found.');
  await store.save();
  return { ok: true };
}
