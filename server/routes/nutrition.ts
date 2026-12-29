import express from 'express';
import { z } from 'zod';
import { analyzeFoodAI, generateDietPlanAI } from '../ai.ts';
import { getPatientId } from '../middleware/auth.ts';
import { foodsFor, loadForPatient } from '../repositories/records.ts';
import { handleAiError } from '../services/aiErrors.ts';
import { createManualPlan, updatePlan, removePlan } from '../services/dietPlans.ts';
import { applyPlanDay } from '../services/dietReminders.ts';
import { foodStats, getPreferences, updatePreferences, logFood, removeFoodLog } from '../services/nutrition.ts';
import { ensurePatientReminders, ensureProfile, REMINDER_SETTINGS } from '../services/patientDefaults.ts';
import { listRecipes, createRecipe, removeRecipe } from '../services/recipes.ts';
import type { DietPlan } from '../types.ts';
import { route } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { round1 } from '../utils/numbers.ts';
import { daysAgo, lastDates } from '../utils/time.ts';
import { updatePreferencesSchema, createRecipeSchema, logFoodSchema, createManualPlanSchema, updatePlanSchema, applyPlanDaySchema } from '../validators/nutrition.ts';

const router = express.Router();
export default router;

const DAIRY_NAME_RE = /\b(milk|curd|dahi|paneer|ghee|butter|cheese|buttermilk|chaas|lassi|khoya|whey|cream|yogurt)\b/i;
const ROOT_VEG_RE =
  /\b(onion|garlic|potato|carrot|beetroot|radish|turnip|ginger|yam|colocasia|sweet potato|tapioca|shallot|asafoetida)\b/i;

router.get(
  '/nutrition/foods',
  route(async (req, res) => {
    const patientId = getPatientId(req);
    const store = await loadForPatient(patientId, ['nutritionPrefs']);
    const q = String(req.query.q || '')
      .toLowerCase()
      .trim();
    const category = String(req.query.category || 'all');
    const dietType = String(req.query.dietType || 'all').toLowerCase();
    const sort = String(req.query.sort || 'name');
    const favOnly = String(req.query.favOnly || 'false') === 'true';
    const foods = await foodsFor(patientId);
    const favIds = new Set(store.nutritionPrefs[patientId]?.favouriteFoodIds || []);
    const limit = Math.max(1, Math.min(700, Number(req.query.limit) || 60));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const categories = Array.from(new Set(foods.map((f) => f.category))).sort((a, b) => a.localeCompare(b));

    const filtered = foods.filter((f) => {
      const matchCat = category === 'all' || f.category === category;
      const isEgg = f.category === 'Egg and Egg Products' || /\begg\b/i.test(f.name);
      const isDairy = f.category === 'Milk and Milk Products' || (f.dietType === 'veg' && DAIRY_NAME_RE.test(f.name));
      let matchType = true;
      if (dietType === 'veg') matchType = f.dietType === 'veg' && !isEgg;
      else if (dietType === 'non_veg') matchType = f.dietType === 'non_veg';
      else if (dietType === 'vegan')
        matchType = f.dietType === 'veg' && !isEgg && !isDairy && !/\bhoney\b/i.test(f.name);
      else if (dietType === 'jain')
        matchType = f.dietType === 'veg' && !isEgg && f.category !== 'Roots and Tubers' && !ROOT_VEG_RE.test(f.name);
      else if (dietType === 'eggetarian') matchType = f.dietType === 'veg' || isEgg;
      const matchFav = !favOnly || favIds.has(f.id);
      const matchQ =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.regionalNames.toLowerCase().includes(q) ||
        (f.code && f.code.toLowerCase().includes(q)) ||
        (f.scientificName && f.scientificName.toLowerCase().includes(q)) ||
        f.category.toLowerCase().includes(q) ||
        f.suitableFor.some((s) => s.toLowerCase().includes(q));
      return matchCat && matchType && matchFav && matchQ;
    });

    filtered.sort((a, b) => {
      switch (sort) {
        case 'protein':
          return b.proteinG - a.proteinG;
        case 'iron':
          return (b.ironMg || 0) - (a.ironMg || 0);
        case 'calcium':
          return (b.calciumMg || 0) - (a.calciumMg || 0);
        case 'vitaminC':
          return (b.vitaminCMg || 0) - (a.vitaminCMg || 0);
        case 'fiber':
          return b.fiberG - a.fiberG;
        case 'calories_asc':
          return a.calories - b.calories;
        default:
          return a.name.localeCompare(b.name);
      }
    });

    res.json({
      foods: filtered.slice(offset, offset + limit),
      totalCount: foods.length,
      filteredCount: filtered.length,
      categories,
    });
  }),
);

router.get(
  '/nutrition/stats',
  route(async (req, res) => {
    res.json(await foodStats(getPatientId(req)));
  }),
);

router.get(
  '/nutrition/preferences',
  route(async (req, res) => {
    res.json(await getPreferences(getPatientId(req)));
  }),
);

router.put(
  '/nutrition/preferences',
  route(async (req, res) => {
    const parsed = updatePreferencesSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid nutrition preferences.' });
    res.json(await updatePreferences(getPatientId(req), parsed.data));
  }),
);

router.get(
  '/nutrition/recipes',
  route(async (req, res) => {
    res.json(await listRecipes(getPatientId(req)));
  }),
);

router.post(
  '/nutrition/custom-recipe',
  route(async (req, res) => {
    const parsed = createRecipeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please provide a recipe name and valid ingredients.' });
    res.status(201).json(await createRecipe(getPatientId(req), parsed.data));
  }),
);

router.delete(
  '/nutrition/recipes/:id',
  route(async (req, res) => {
    res.json(await removeRecipe(getPatientId(req), req.params.id));
  }),
);

router.post(
  '/ai/food-analyze',
  route(
    async (req, res) => {
      const schema = z.object({
        language: z.enum(['en', 'gu', 'hi']).default('en'),
        query: z.string().max(300).optional(),
        imageBase64: z.string().max(10_000_000).optional(),
        mimeType: z.string().max(80).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || (!parsed.data.query && !parsed.data.imageBase64)) {
        return res.status(400).json({ error: 'Please upload a meal photo or type a food name.' });
      }
      try {
        const result = await analyzeFoodAI(parsed.data);
        res.json(result);
      } catch (err) {
        handleAiError(res, err);
      }
    },
    { retry: false },
  ),
);

router.post(
  '/nutrition/log',
  route(async (req, res) => {
    const parsed = logFoodSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid meal log entry.' });
    res.status(201).json(await logFood(getPatientId(req), parsed.data));
  }),
);

router.delete(
  '/nutrition/log/:id',
  route(async (req, res) => {
    res.json(await removeFoodLog(getPatientId(req), req.params.id));
  }),
);

router.get(
  '/nutrition/progress',
  route(async (req, res) => {
    const daysParam = req.query.range === 'monthly' ? 30 : 7;
    const patientId = getPatientId(req);
    const store = await loadForPatient(patientId, [
      ...REMINDER_SETTINGS,
      ['foodLogs', { date: { $gte: daysAgo(daysParam) } }],
      ['waterLogs', { date: { $gte: daysAgo(daysParam) } }],
    ]);
    const rem = ensurePatientReminders(store, patientId);
    const tz = rem.notificationPrefs.timezone || 'Asia/Kolkata';

    const dateList = lastDates(tz, daysParam);

    const daily = dateList.map((dateStr) => {
      const logs = store.foodLogs.filter((l) => l.date === dateStr);
      const calories = Math.round(logs.reduce((s, l) => s + (l.calories || 0), 0));
      const proteinG = round1(logs.reduce((s, l) => s + (l.proteinG || 0), 0));
      const carbsG = round1(logs.reduce((s, l) => s + (l.carbsG || 0), 0));
      const fatG = round1(logs.reduce((s, l) => s + (l.fatG || 0), 0));
      const fiberG = round1(logs.reduce((s, l) => s + (l.fiberG || 0), 0));
      const foodWater = logs.filter((l) => l.mealType === 'water').length;
      const remWater = store.waterLogs.filter((w) => w.date === dateStr && w.status === 'completed').length;
      return {
        date: dateStr,
        label: dateStr.slice(5),
        calories,
        proteinG,
        carbsG,
        fatG,
        fiberG,
        waterGlasses: Math.max(foodWater, remWater),
        mealsLogged: logs.filter((l) => l.mealType !== 'water').length,
      };
    });

    const activeDays = daily.filter((d) => d.mealsLogged > 0);
    const avgDenom = activeDays.length || 1;
    res.json({
      range: daysParam === 30 ? 'monthly' : 'weekly',
      timezone: tz,
      daily,
      summary: {
        daysWithLogs: activeDays.length,
        avgCalories: Math.round(activeDays.reduce((s, d) => s + d.calories, 0) / avgDenom),
        avgProteinG: round1(activeDays.reduce((s, d) => s + d.proteinG, 0) / avgDenom),
        avgFiberG: round1(activeDays.reduce((s, d) => s + d.fiberG, 0) / avgDenom),
        totalWaterGlasses: daily.reduce((s, d) => s + d.waterGlasses, 0),
      },
    });
  }),
);

router.post(
  '/nutrition/diet-plan/manual',
  route(async (req, res) => {
    const parsed = createManualPlanSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please fill in valid weekly timetable entries.' });
    res.status(201).json(await createManualPlan(getPatientId(req), parsed.data));
  }),
);

router.put(
  '/nutrition/diet-plan/:id',
  route(async (req, res) => {
    const parsed = updatePlanSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid diet plan update.' });
    res.json(await updatePlan(getPatientId(req), req.params.id, parsed.data));
  }),
);

router.delete(
  '/nutrition/diet-plan/:id',
  route(async (req, res) => {
    res.json(await removePlan(getPatientId(req), req.params.id));
  }),
);

router.post(
  '/nutrition/diet-plan/:id/apply-reminders',
  route(async (req, res) => {
    const parsed = applyPlanDaySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid reminder day selection.' });
    res.json(await applyPlanDay(getPatientId(req), req.params.id, parsed.data));
  }),
);

router.post(
  '/ai/diet-plan',
  route(
    async (req, res) => {
      const schema = z.object({
        language: z.enum(['en', 'gu', 'hi']).default('en'),
        title: z.string().max(120).optional(),
        age: z.number().int().min(1).max(120).optional(),
        sex: z.string().max(30).optional(),
        heightCm: z.number().positive().max(260).nullable().optional(),
        weightKg: z.number().positive().max(400).nullable().optional(),
        goal: z.string().max(80).default('Weight maintenance'),
        condition: z.string().max(150).default('None'),
        conditions: z.array(z.string().max(80)).max(15).optional(),
        dietType: z.string().max(60).default('Vegetarian'),
        cuisineFocus: z.string().max(60).default('Gujarati'),
        allergies: z.array(z.string().max(60)).max(30).optional(),
        dislikedFoods: z.array(z.string().max(60)).max(40).optional(),
        preferredFoods: z.array(z.string().max(60)).max(40).optional(),
        dailyBudgetInr: z.number().min(20).max(10000).optional(),
        mealsPerDay: z.number().int().min(2).max(7).default(5),
        activityLevel: z.string().max(40).default('Moderate'),
        weeksCount: z.number().int().min(1).max(4).default(1),
        kidneyContext: z
          .object({
            stage: z.string().max(60).default(''),
            onDialysis: z.boolean().default(false),
            labNotes: z.string().max(300).default(''),
          })
          .optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid diet plan inputs.' });

      const patientId = getPatientId(req);
      const store = await loadForPatient(
        patientId,
        ['patientProfiles', 'medicines', ['medicalReports', 3]],
        ['dietPlans'],
      );
      const profile = ensureProfile(store, patientId);

      const mergedConditions = Array.from(
        new Set(
          [
            ...(parsed.data.conditions || []),
            ...(parsed.data.condition && parsed.data.condition.toLowerCase() !== 'none' ? [parsed.data.condition] : []),
          ].filter((c) => c && c.toLowerCase() !== 'none'),
        ),
      );
      const allergies = parsed.data.allergies ?? profile.allergies;
      const activeMeds = store.medicines
        .filter((m) => !m.discontinued)
        .map(
          (m) =>
            `${m.name}${m.strength || m.prescribedDose ? ` (${[m.strength, m.prescribedDose].filter(Boolean).join(', ')})` : ''}`,
        );
      const reportsSummary = store.medicalReports

        .slice(0, 3)
        .map((r) => `${r.reportType} (${r.reportDate}): ${r.aiExplanation.slice(0, 120)}`)
        .join(' | ');

      try {
        const plan = await generateDietPlanAI({
          language: parsed.data.language,
          age: parsed.data.age ?? (profile.age || 'not given'),
          sex: parsed.data.sex ?? (profile.sex || 'not given'),
          heightCm: parsed.data.heightCm ?? profile.heightCm,
          weightKg: parsed.data.weightKg ?? profile.weightKg,
          goal: parsed.data.goal,
          condition: mergedConditions[0] || 'None',
          conditions: mergedConditions,
          dietType: parsed.data.dietType,
          cuisineFocus: parsed.data.cuisineFocus,
          allergies,
          dislikedFoods: parsed.data.dislikedFoods,
          preferredFoods: parsed.data.preferredFoods,
          dailyBudgetInr: parsed.data.dailyBudgetInr,
          mealsPerDay: parsed.data.mealsPerDay,
          activityLevel: parsed.data.activityLevel,
          weeksCount: parsed.data.weeksCount,
          kidneyContext: parsed.data.kidneyContext,
          currentMedications: activeMeds,
          reportsSummary,
          foodDatabase: await foodsFor(patientId),
        });
        const record: DietPlan = {
          id: makeId('diet'),
          patientId,
          createdAt: new Date().toISOString(),
          title: parsed.data.title || `${parsed.data.goal} (${parsed.data.weeksCount}W AI Plan)`,
          goal: parsed.data.goal,
          condition: mergedConditions.length > 0 ? mergedConditions.join(', ') : 'None',
          conditions: mergedConditions,
          dietType: parsed.data.dietType,
          cuisineFocus: parsed.data.cuisineFocus,
          allergies,
          dislikedFoods: parsed.data.dislikedFoods,
          dailyBudgetInr: parsed.data.dailyBudgetInr,
          mealsPerDay: parsed.data.mealsPerDay,
          kidneyContext: parsed.data.kidneyContext,
          ...plan,
        };
        store.dietPlans.unshift(record);
        await store.save();
        res.status(201).json({ plan: record });
      } catch (err) {
        handleAiError(res, err);
      }
    },
    { retry: false },
  ),
);
