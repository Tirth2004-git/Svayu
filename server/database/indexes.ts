import type { Model } from 'mongoose';
import * as models from '../models/index.ts';

export const ALL_MODELS: Model<any>[] = Object.values(models);

/** Creates collections and any missing indexes. It never drops an index or changes a record. */
export async function ensureIndexes(): Promise<void> {
  for (const model of ALL_MODELS) {
    try {
      await model.createCollection();
    } catch (err) {
      if ((err as { codeName?: string }).codeName !== 'NamespaceExists') throw err;
    }
    await model.createIndexes();
  }
}
