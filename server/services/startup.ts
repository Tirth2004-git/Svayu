import { Setting } from '../models/index.ts';
import { openFields, sealFields } from '../encryption.ts';
import { loadIndianNutritionDataset, mergeFoodDatabases } from '../nutritionDb.ts';
import { newDocument, type RecordKey, RECORDS } from '../repositories/records.ts';
import { INITIAL_FOOD_DATABASE, INITIAL_HOSPITALS, INITIAL_MEDICINE_REFERENCE } from '../seedData.ts';
import { logger } from '../utils/logger.ts';

const CHECK_ID = 'encryption-check';
const HOSPITALS_SEEDED = 'hospitals-seeded';

/**
 * Stops a server that has a different HEALTH_DATA_ENCRYPTION_KEY from the one the data was saved with.
 * Otherwise it would save new records that the right key cannot open.
 */
export async function checkEncryptionKey({ readOnly = false } = {}): Promise<void> {
  if (!readOnly) {
    await Setting.collection.updateOne(
      { _id: CHECK_ID as never },
      { $setOnInsert: { value: sealFields({ ok: true }, CHECK_ID) } },
      { upsert: true },
    );
  }
  const saved = await Setting.collection.findOne({ _id: CHECK_ID as never });
  if (!saved) return; // A new database, opened without writing to it
  try {
    openFields(saved.value, CHECK_ID);
  } catch {
    throw new Error('HEALTH_DATA_ENCRYPTION_KEY is not the key this database was saved with. Nothing was changed.');
  }
}

/** Fills the public lists (foods, hospitals, medicine information) when a database has none yet. */
export async function seedReferenceData(): Promise<void> {
  // Once only: an admin may empty the hospital list, and a restart must not bring the samples back
  if (!(await Setting.collection.findOne({ _id: HOSPITALS_SEEDED as never }))) {
    await seed('hospitals', () => INITIAL_HOSPITALS);
    await Setting.collection.updateOne({ _id: HOSPITALS_SEEDED as never }, { $setOnInsert: { value: 'yes' } }, { upsert: true });
  }
  await seed('medicineReference', () => INITIAL_MEDICINE_REFERENCE);
  await seed('foodDatabase', () => mergeFoodDatabases(INITIAL_FOOD_DATABASE, loadIndianNutritionDataset()).merged);
}

async function seed(key: RecordKey, rows: () => object[]): Promise<void> {
  const { collection } = RECORDS[key].model;
  if (await collection.findOne({ ownerId: { $exists: false } }, { projection: { _id: 1 } })) return;
  const list = rows();
  const documents = list.map((row, i) => ({
    ...newDocument(key, row, RECORDS[key].order === 'newest_first' ? list.length - i : i + 1),
    migratedFrom: 'seed',
  }));
  try {
    await collection.insertMany(documents as never[], { ordered: false });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err; // Another server filled it at the same moment
  }
  logger.info('reference_data_added', { list: key, count: documents.length });
}
