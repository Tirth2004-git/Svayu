import { type Model, model, Schema, type SchemaDefinition } from 'mongoose';

export const LANGUAGES = ['en', 'gu', 'hi'];
export const SLOTS = ['morning', 'afternoon', 'evening', 'night'];
export const FOOD_TIMINGS = ['before_food', 'after_food', 'with_food'];
export const MEDICINE_FORMS = [
  'tablet',
  'capsule',
  'syrup',
  'drops',
  'injection',
  'inhaler',
  'powder',
  'ointment',
  'other',
];
export const FREQUENCY_PRESETS = ['once', 'twice', 'thrice', 'four', 'custom'];
export const MEAL_REMINDERS = [
  'early_water',
  'breakfast',
  'mid_morning',
  'lunch',
  'evening_snack',
  'dinner',
  'bedtime',
];

const requiredText = { type: String, required: true };
export const text = { type: String };
export const patientRef = { type: String, ref: 'Patient', required: true };
export { requiredText };

export type IndexSpec = [fields: Record<string, 1 | -1>, options?: Record<string, unknown>];

/**
 * Builds a model whose schema lists every field of a record plus how it is stored.
 *
 * Records keep their existing text ids (such as "pat-1a2b...") as _id, so every link between records
 * and every id already held by the app stays valid. Fields that are not needed to look a record up
 * are encrypted together in `sealed`; see repositories/records.ts.
 */
export function defineModel(
  name: string,
  collection: string,
  fields: SchemaDefinition,
  indexes: IndexSpec[] = [],
): Model<any> {
  const schema = new Schema(
    {
      _id: { type: String, required: true },
      ...fields,
      sealed: String,
      rev: Number, // Raised on every change, so two people saving at once cannot overwrite each other
      seq: Number, // Keeps records in the order they were added
      expireAt: Date,
      savedAt: Date,
      migratedFrom: String, // 'seed', or the JSON file's fingerprint. Absent on records made in the app
    },
    { collection, strict: 'throw', id: false, versionKey: false, minimize: false },
  );
  for (const [spec, options] of indexes) schema.index(spec, options);
  return model(name, schema);
}

/** Lets MongoDB delete old records by itself once their expireAt time has passed. */
export const EXPIRES: IndexSpec = [{ expireAt: 1 }, { expireAfterSeconds: 0 }];
