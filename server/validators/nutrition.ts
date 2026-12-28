import { z } from 'zod';
import { day } from './common.ts';

export const updatePreferencesSchema = z.object({
  favouriteFoodIds: z.array(z.string().max(120)).max(300).optional(),
  dislikedFoods: z.array(z.string().max(80)).max(100).optional(),
  preferredFoods: z.array(z.string().max(80)).max(100).optional(),
  dailyBudgetInr: z.number().min(20).max(10000).optional(),
  mealsPerDay: z.number().int().min(2).max(7).optional(),
});

export const createRecipeSchema = z.object({
  name: z.string().trim().min(2).max(100),
  servings: z.number().int().min(1).max(20).default(1),
  dietType: z.enum(['veg', 'non_veg']).default('veg'),
  ingredients: z
    .array(
      z.object({
        foodId: z.string().min(1).max(120),
        grams: z.number().positive().max(5000),
      }),
    )
    .min(1)
    .max(30),
});

export const logFoodSchema = z.object({
  mealType: z.enum(['breakfast', 'lunch', 'snack', 'dinner', 'water']),
  foodName: z.string().min(1).max(160),
  serving: z.string().max(100).default('1 serving'),
  calories: z.number().min(0).max(5000),
  carbsG: z.number().min(0).max(1000).default(0),
  proteinG: z.number().min(0).max(500).default(0),
  fatG: z.number().min(0).max(500).default(0),
  fiberG: z.number().min(0).max(200).default(0),
  date: day.optional(),
  isPhotoEstimate: z.boolean().default(false),
  confirmedByUser: z.boolean().default(true),
});

const mealEntrySchema = z.object({
  foodId: z.string().min(1).max(120),
  grams: z.number().positive().max(3000),
});
const dayInputSchema = z.object({
  day: z.string().min(1).max(40),
  mealTimings: z
    .object({
      breakfast: z.string().optional(),
      morningSnack: z.string().optional(),
      lunch: z.string().optional(),
      snack: z.string().optional(),
      dinner: z.string().optional(),
    })
    .optional(),
  meals: z.object({
    breakfast: z.array(mealEntrySchema).max(15).default([]),
    morningSnack: z.array(mealEntrySchema).max(15).default([]),
    lunch: z.array(mealEntrySchema).max(15).default([]),
    snack: z.array(mealEntrySchema).max(15).default([]),
    dinner: z.array(mealEntrySchema).max(15).default([]),
  }),
});
export const createManualPlanSchema = z.object({
  title: z.string().trim().min(2).max(120).default('My Weekly Timetable'),
  goal: z.string().max(80).default('Weight maintenance'),
  conditions: z.array(z.string().max(80)).max(15).default([]),
  dietType: z.string().max(60).default('Vegetarian'),
  notes: z.string().max(600).default(''),
  days: z.array(dayInputSchema).min(1).max(7),
});

export const updatePlanSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  weekNumber: z.number().int().min(1).max(4).optional(),
  dayIndex: z.number().int().min(0).max(6).optional(),
  mealSlot: z.enum(['breakfast', 'morningSnack', 'lunch', 'snack', 'dinner']).optional(),
  mealText: z.string().max(400).optional(),
});

export const applyPlanDaySchema = z.object({
  weekNumber: z.number().int().min(1).max(4).default(1),
  dayIndex: z.number().int().min(0).max(6).default(0),
});
