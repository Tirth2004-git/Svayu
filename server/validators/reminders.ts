import { z } from 'zod';
import { day, moment, pastMoment, timeOfDay, timezone } from './common.ts';

export const updateDietReminderSchema = z.object({
  label: z.string().min(1).max(80).optional(),
  time: timeOfDay.optional(),
  recommendedFood: z.string().max(300).optional(),
  useDietPlanFood: z.boolean().optional(),
  enabled: z.boolean().optional(),
  snoozeMinutes: z.number().int().min(5).max(30).optional(),
});

export const applySuggestionsSchema = z.object({
  meals: z
    .array(
      z.object({
        mealType: z.enum([
          'early_water',
          'breakfast',
          'mid_morning',
          'lunch',
          'evening_snack',
          'dinner',
          'bedtime',
        ]),
        suggestedTime: timeOfDay.optional(),
        foodName: z.string().min(1).max(300),
        enabled: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(14),
});

export const recordDietAnswerSchema = z.object({
  reminderId: z.string(),
  date: day.optional(),
  status: z.enum(['completed', 'skipped', 'snoozed', 'missed', 'pending']),
  snoozeMinutes: z.number().int().min(1).max(120).optional(),
  snoozedUntil: moment.optional(),
  answeredAt: pastMoment.optional(),
  note: z.string().max(200).default(''),
});

export const updateWaterSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  intervalMinutes: z.number().int().min(15).max(360).optional(),
  startTime: timeOfDay.optional(),
  endTime: timeOfDay.optional(),
  dailyGoalGlasses: z.number().int().min(1).max(24).optional(),
  glassMl: z.number().int().min(100).max(1000).optional(),
});

export const recordWaterSchema = z.object({
  scheduledTime: timeOfDay,
  date: day.optional(),
  status: z.enum(['completed', 'skipped', 'snoozed', 'missed']),
  answeredAt: pastMoment.optional(),
  snoozeMinutes: z.number().int().min(1).max(120).optional(),
});

export const updateReminderSettingsSchema = z.object({
  medicineChannelEnabled: z.boolean().optional(),
  dietChannelEnabled: z.boolean().optional(),
  waterChannelEnabled: z.boolean().optional(),
  medicineSound: z.enum(['gentle', 'chime', 'bell', 'drop', 'silent']).optional(),
  dietSound: z.enum(['gentle', 'chime', 'bell', 'drop', 'silent']).optional(),
  waterSound: z.enum(['gentle', 'chime', 'bell', 'drop', 'silent']).optional(),
  vibrationEnabled: z.boolean().optional(),
  voiceEnabled: z.boolean().optional(),
  missedAlertAfterMinutes: z.number().int().min(5).max(180).optional(),
  defaultSnoozeMinutes: z.union([z.literal(5), z.literal(10), z.literal(15)]).optional(),
  timezone: timezone.optional(),
  language: z.enum(['en', 'gu', 'hi']).optional(),
});
