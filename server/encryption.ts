import crypto from 'crypto';
import type { FoodItem, StoreData } from './types.ts';

/**
 * AES-256-GCM encryption for health data at rest.
 * Server-only: never import this file from frontend code (src/).
 */

const PREFIX = 'enc:v1:';

function getEncryptionKey(): Buffer | null {
  const raw = process.env.HEALTH_DATA_ENCRYPTION_KEY?.trim();
  if (!raw || raw.length < 16) return null;
  return crypto.createHash('sha256').update(raw).digest();
}

export function isEncryptionConfigured(): boolean {
  return getEncryptionKey() !== null;
}

function encryptWithKey(value: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

/** Throws when the value is malformed, was tampered with, or was written with another key. */
function decryptWithKey(stored: string, key: Buffer): string {
  const parts = stored.split(':');
  if (!stored.startsWith(PREFIX) || parts.length !== 5) throw new Error('Malformed encrypted value');
  const tag = Buffer.from(parts[3], 'base64url');
  if (tag.length !== 16) throw new Error('Malformed encrypted value');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[2], 'base64url'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(parts[4], 'base64url')), decipher.final()]).toString('utf8');
}

// ---------- Single fields ----------
export function encryptSensitive(plaintext: string): string {
  const value = String(plaintext || '');
  if (!value) return '';
  const key = getEncryptionKey();
  if (!key) return value; // Transparent preview mode when env key isn't set
  return encryptWithKey(value, key);
}

export function decryptSensitive(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith(PREFIX)) return stored;
  const key = getEncryptionKey();
  if (!key) return '[Encrypted — configure HEALTH_DATA_ENCRYPTION_KEY]';
  try {
    return decryptWithKey(stored, key);
  } catch {
    return '[Unable to decrypt record]';
  }
}

// ---------- MongoDB records ----------
function requireKey(): Buffer {
  const key = getEncryptionKey();
  if (!key) throw new Error('HEALTH_DATA_ENCRYPTION_KEY is missing or shorter than 16 characters.');
  return key;
}

/** Encrypts a record's private fields. `owner` (collection and id) is checked on opening, so they cannot be swapped. */
export function sealFields(fields: unknown, owner: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', requireKey(), iv);
  cipher.setAAD(Buffer.from(owner));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(fields), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}

export function openFields(sealed: string, owner: string): Record<string, unknown> {
  const data = Buffer.from(sealed, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', requireKey(), data.subarray(0, 12));
  decipher.setAAD(Buffer.from(owner));
  decipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8'));
}

/** Keyed hash for finding a record by a private value, such as an email, without storing the value readably. */
export function lookupHash(kind: string, value: string): string {
  return crypto.createHmac('sha256', requireKey()).update(`lookup:${kind}:${value}`).digest('base64url');
}

// ---------- Whole JSON store (read by the migration) ----------
interface SealedStore {
  encryptedRecords: string;
  hospitals: StoreData['hospitals'];
  medicineReference: StoreData['medicineReference'];
  foodDatabase: FoodItem[];
}

/** Custom recipes are also listed in the food database, where they are personal data. */
export function isPersonalFood(food: FoodItem): boolean {
  return food.id.startsWith('recipe-');
}

/**
 * Returns what should be written to disk. Only public reference data stays readable; every other
 * collection, including any added later, goes into the encrypted part.
 * Without a configured key the store is returned unchanged.
 */
export function sealStore(store: StoreData): StoreData | SealedStore {
  const key = getEncryptionKey();
  if (!key) return store;
  const { hospitals, medicineReference, foodDatabase, ...records } = store;
  const personalFoods = foodDatabase.filter(isPersonalFood);
  return {
    encryptedRecords: encryptWithKey(JSON.stringify({ records, personalFoods }), key),
    hospitals,
    medicineReference,
    foodDatabase: foodDatabase.filter((f) => !isPersonalFood(f)),
  };
}

/** Accepts both encrypted files and the older readable format. */
export function openStore(parsed: StoreData | SealedStore): StoreData {
  if (!('encryptedRecords' in parsed)) return parsed;
  const key = getEncryptionKey();
  if (!key) {
    throw new Error(
      'Saved health data is encrypted, but HEALTH_DATA_ENCRYPTION_KEY is missing or shorter than 16 characters. Set the original key and restart. The data file was not changed.',
    );
  }
  let plaintext: string;
  try {
    plaintext = decryptWithKey(parsed.encryptedRecords, key);
  } catch {
    throw new Error(
      'Saved health data could not be decrypted: HEALTH_DATA_ENCRYPTION_KEY differs from the key that encrypted it, or the file is damaged. The data file was not changed.',
    );
  }
  const { records, personalFoods } = JSON.parse(plaintext) as {
    records: Omit<StoreData, 'hospitals' | 'medicineReference' | 'foodDatabase'>;
    personalFoods: FoodItem[];
  };
  return {
    ...records,
    hospitals: parsed.hospitals,
    medicineReference: parsed.medicineReference,
    foodDatabase: [...personalFoods, ...(parsed.foodDatabase || [])],
  };
}
