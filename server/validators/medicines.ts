import { z } from 'zod';
import { day, dayOrEmpty, moment, pastMoment, timeOfDay } from './common.ts';

export const createMedicineSchema = z.object({
  name: z.string().min(1).max(120),
  genericName: z.string().max(120).default(''),
  medicineType: z
    .enum(['tablet', 'capsule', 'syrup', 'drops', 'injection', 'inhaler', 'powder', 'ointment', 'other'])
    .default('tablet'),
  strength: z.string().max(60).default(''),
  prescribedDose: z.string().min(1).max(80),
  frequency: z.string().max(80).default('Once daily'),
  frequencyPreset: z.enum(['once', 'twice', 'thrice', 'four', 'custom']).default('once'),
  slots: z.array(z.enum(['morning', 'afternoon', 'evening', 'night'])).default([]),
  reminderTimes: z.array(timeOfDay).max(12).default([]),
  foodTiming: z.enum(['before_food', 'after_food', 'with_food']).default('after_food'),
  startDate: dayOrEmpty.optional(),
  endDate: dayOrEmpty.default(''),
  prescribingDoctor: z.string().max(120).default(''),
  instructions: z.string().max(300).default(''),
  enabled: z.boolean().default(true),
});

export const updateMedicineSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  genericName: z.string().max(120).optional(),
  medicineType: z
    .enum(['tablet', 'capsule', 'syrup', 'drops', 'injection', 'inhaler', 'powder', 'ointment', 'other'])
    .optional(),
  strength: z.string().max(60).optional(),
  prescribedDose: z.string().min(1).max(80).optional(),
  frequency: z.string().max(80).optional(),
  frequencyPreset: z.enum(['once', 'twice', 'thrice', 'four', 'custom']).optional(),
  slots: z.array(z.enum(['morning', 'afternoon', 'evening', 'night'])).optional(),
  reminderTimes: z.array(timeOfDay).max(12).optional(),
  foodTiming: z.enum(['before_food', 'after_food', 'with_food']).optional(),
  startDate: dayOrEmpty.optional(),
  endDate: dayOrEmpty.optional(),
  prescribingDoctor: z.string().max(120).optional(),
  instructions: z.string().max(300).optional(),
  enabled: z.boolean().optional(),
  paused: z.boolean().optional(),
  discontinued: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const changeMedicineStateSchema = z.object({
  active: z.boolean().optional(),
  enabled: z.boolean().optional(),
  paused: z.boolean().optional(),
  discontinued: z.boolean().optional(),
  endDate: dayOrEmpty.optional(),
});

export const recordDoseSchema = z.object({
  medicineId: z.string(),
  slot: z.enum(['morning', 'afternoon', 'evening', 'night']).optional(),
  reminderTime: timeOfDay.optional(),
  date: day.optional(),
  status: z.enum(['taken', 'missed', 'skipped_instructed', 'delayed', 'pending']),
  snoozeMinutes: z.number().int().min(1).max(120).optional(),
  snoozedUntil: moment.optional(),
  answeredAt: pastMoment.optional(),
  note: z.string().max(200).default(''),
});
