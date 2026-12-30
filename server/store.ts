import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { loadIndianNutritionDataset, mergeFoodDatabases } from './nutritionDb.ts';
import {
  INITIAL_FOOD_DATABASE,
  INITIAL_HOSPITALS,
  INITIAL_MEDICINE_REFERENCE,
} from './seedData.ts';
import type {
  AuditLog,
  DietReminderSchedule,
  NotificationPreferences,
  PatientProfile,
  StoreData,
  UserRole,
  WaterReminderConfig,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'clinexa-store.json');

// Verify confined path boundary
if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path');
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signToken(payload: { userId: string; role: UserRole; name: string; email: string }): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24; // 24h
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token: string): { userId: string; role: UserRole; name: string; email: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return {
      userId: String(parsed.userId),
      role: parsed.role as UserRole,
      name: String(parsed.name),
      email: String(parsed.email),
    };
  } catch {
    return null;
  }
}

export function defaultProfile(patientId: string): PatientProfile {
  return {
    id: patientId,
    fullName: '',
    age: 34,
    sex: 'male',
    bloodGroup: '',
    district: 'Ahmedabad',
    phone: '',
    heightCm: null,
    weightKg: null,
    allergies: [],
    existingConditions: [],
    emergencyContactName: '',
    emergencyContactPhone: '',
    doctorAccessConsent: true,
    shareReportsConsent: true,
    analyticsConsent: false,
    language: 'en',
    updatedAt: new Date().toISOString(),
  };
}

function buildSeededFoodDatabase() {
  const imported = loadIndianNutritionDataset();
  return mergeFoodDatabases(INITIAL_FOOD_DATABASE, imported).merged;
}

export function defaultDietReminders(patientId: string): DietReminderSchedule[] {
  const now = new Date().toISOString();
  return [
    {
      id: `dietrem-${patientId}-early_water`,
      patientId,
      mealType: 'early_water',
      label: 'Early Morning Water',
      time: '06:30',
      recommendedFood: '250 ml warm water (optional soaked jeera or lemon)',
      useDietPlanFood: false,
      enabled: true,
      snoozeMinutes: 10,
      updatedAt: now,
    },
    {
      id: `dietrem-${patientId}-breakfast`,
      patientId,
      mealType: 'breakfast',
      label: 'Breakfast',
      time: '08:30',
      recommendedFood: 'Moong chilla or poha with vegetables & curd',
      useDietPlanFood: true,
      enabled: true,
      snoozeMinutes: 10,
      updatedAt: now,
    },
    {
      id: `dietrem-${patientId}-mid_morning`,
      patientId,
      mealType: 'mid_morning',
      label: 'Mid-Morning Snack',
      time: '11:00',
      recommendedFood: '1 seasonal fruit (guava / papaya / apple) & roasted chana',
      useDietPlanFood: false,
      enabled: true,
      snoozeMinutes: 10,
      updatedAt: now,
    },
    {
      id: `dietrem-${patientId}-lunch`,
      patientId,
      mealType: 'lunch',
      label: 'Lunch',
      time: '13:30',
      recommendedFood: 'Bajra rotla / chapati, moong dal, green sabzi, salad & chaas',
      useDietPlanFood: true,
      enabled: true,
      snoozeMinutes: 10,
      updatedAt: now,
    },
    {
      id: `dietrem-${patientId}-evening_snack`,
      patientId,
      mealType: 'evening_snack',
      label: 'Evening Snack',
      time: '17:00',
      recommendedFood: 'Sprouts chaat or handful of soaked almonds/walnuts',
      useDietPlanFood: true,
      enabled: true,
      snoozeMinutes: 10,
      updatedAt: now,
    },
    {
      id: `dietrem-${patientId}-dinner`,
      patientId,
      mealType: 'dinner',
      label: 'Dinner',
      time: '20:00',
      recommendedFood: 'Light moong dal khichdi with seasonal sabzi & kachumber',
      useDietPlanFood: true,
      enabled: true,
      snoozeMinutes: 10,
      updatedAt: now,
    },
    {
      id: `dietrem-${patientId}-bedtime`,
      patientId,
      mealType: 'bedtime',
      label: 'Bedtime Nutrition',
      time: '22:00',
      recommendedFood: 'Warm low-fat turmeric milk or plain warm water',
      useDietPlanFood: false,
      enabled: false,
      snoozeMinutes: 10,
      updatedAt: now,
    },
  ];
}

export function defaultWaterConfig(patientId: string): WaterReminderConfig {
  return {
    patientId,
    enabled: true,
    intervalMinutes: 90,
    startTime: '07:00',
    endTime: '22:00',
    dailyGoalGlasses: 8,
    glassMl: 250,
    updatedAt: new Date().toISOString(),
  };
}

export function defaultNotificationPrefs(patientId: string, language: 'en' | 'gu' | 'hi' = 'en'): NotificationPreferences {
  return {
    patientId,
    medicineChannelEnabled: true,
    dietChannelEnabled: true,
    waterChannelEnabled: true,
    medicineSound: 'bell',
    dietSound: 'gentle',
    waterSound: 'drop',
    vibrationEnabled: true,
    voiceEnabled: true,
    missedAlertAfterMinutes: 30,
    defaultSnoozeMinutes: 10,
    timezone: 'Asia/Kolkata',
    language,
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyStore(): StoreData {
  return {
    users: [],
    adminCredential: null,
    patientProfiles: {
      'patient-primary': defaultProfile('patient-primary'),
    },
    symptomHistory: [],
    medicalReports: [],
    medicines: [],
    medicationLogs: [],
    dietReminders: defaultDietReminders('patient-primary'),
    dietReminderLogs: [],
    waterConfigs: {
      'patient-primary': defaultWaterConfig('patient-primary'),
    },
    waterLogs: [],
    notificationPrefs: {
      'patient-primary': defaultNotificationPrefs('patient-primary'),
    },
    familyMembers: [],
    familyOtpChallenges: [],
    familyDevices: [],
    familyMedicines: [],
    familyDoseLogs: [],
    familyDeliveries: [],
    foodLogs: [],
    dietPlans: [],
    customRecipes: [],
    nutritionPrefs: {},
    vitals: [],
    timelineEvents: [],
    doctorSummaries: [],
    hospitals: INITIAL_HOSPITALS,
    foodDatabase: buildSeededFoodDatabase(),
    medicineReference: INITIAL_MEDICINE_REFERENCE,
    auditLogs: [],
  };
}

let cachedStore: StoreData | null = null;

export function readStore(): StoreData {
  if (cachedStore) return cachedStore;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreData;
      let dirty = false;

      // Ensure reference collections exist
      if (!parsed.hospitals || parsed.hospitals.length === 0) {
        parsed.hospitals = INITIAL_HOSPITALS;
        dirty = true;
      }
      if (!parsed.foodDatabase || parsed.foodDatabase.length === 0) {
        parsed.foodDatabase = buildSeededFoodDatabase();
        dirty = true;
      } else {
        // Automatically migrate existing stores to include ALL 620 IFCT/Gopalan foods
        const importedCount = parsed.foodDatabase.filter(
          (f) => f.source === 'IFCT2017' || f.source === 'Gopalan2004'
        ).length;
        if (importedCount < 620) {
          const nonIfct = parsed.foodDatabase.filter(
            (f) => f.source !== 'IFCT2017' && f.source !== 'Gopalan2004'
          );
          const imported = loadIndianNutritionDataset();
          const { merged, added } = mergeFoodDatabases(nonIfct, imported);
          if (added > 0) {
            parsed.foodDatabase = merged;
            dirty = true;
            console.log(`[Svayu] Synced ${added} Indian nutrition foods (total: ${merged.length}) into store.`);
          }
        }
      }
      if (!parsed.medicineReference || parsed.medicineReference.length === 0) {
        parsed.medicineReference = INITIAL_MEDICINE_REFERENCE;
        dirty = true;
      }
      if (!parsed.patientProfiles) {
        parsed.patientProfiles = { 'patient-primary': defaultProfile('patient-primary') };
        dirty = true;
      }
      if (!parsed.auditLogs) {
        parsed.auditLogs = [];
        dirty = true;
      }
      if (!parsed.dietReminders) {
        parsed.dietReminders = defaultDietReminders('patient-primary');
        dirty = true;
      }
      if (!parsed.dietReminderLogs) {
        parsed.dietReminderLogs = [];
        dirty = true;
      }
      if (!parsed.waterConfigs) {
        parsed.waterConfigs = { 'patient-primary': defaultWaterConfig('patient-primary') };
        dirty = true;
      }
      if (!parsed.waterLogs) {
        parsed.waterLogs = [];
        dirty = true;
      }
      if (!parsed.notificationPrefs) {
        parsed.notificationPrefs = { 'patient-primary': defaultNotificationPrefs('patient-primary') };
        dirty = true;
      }
      if (!parsed.familyMembers) {
        parsed.familyMembers = [];
        dirty = true;
      }
      if (!parsed.familyOtpChallenges) {
        parsed.familyOtpChallenges = [];
        dirty = true;
      }
      if (!parsed.familyDevices) {
        parsed.familyDevices = [];
        dirty = true;
      }
      if (!parsed.familyMedicines) {
        parsed.familyMedicines = [];
        dirty = true;
      }
      if (!parsed.familyDoseLogs) {
        parsed.familyDoseLogs = [];
        dirty = true;
      }
      if (!parsed.familyDeliveries) {
        parsed.familyDeliveries = [];
        dirty = true;
      }
      if (!parsed.customRecipes) {
        parsed.customRecipes = [];
        dirty = true;
      }
      if (!parsed.nutritionPrefs) {
        parsed.nutritionPrefs = {};
        dirty = true;
      }

      cachedStore = parsed;
      if (dirty) {
        writeStore(cachedStore);
      }
      return cachedStore;
    }
  } catch (err) {
    console.error('Failed to read store, initializing fresh:', err);
  }
  cachedStore = createEmptyStore();
  writeStore(cachedStore);
  console.log(`[Svayu] Initialized store with ${cachedStore.foodDatabase.length} foods and ${cachedStore.hospitals.length} hospitals.`);
  return cachedStore;
}

export function writeStore(data: StoreData): void {
  cachedStore = data;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

export function addAuditLog(
  store: StoreData,
  actorRole: AuditLog['actorRole'],
  actorName: string,
  action: string,
  target: string,
  detail: string
): AuditLog {
  const entry: AuditLog = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    actorRole,
    actorName,
    action,
    target,
    detail,
  };
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 500) {
    store.auditLogs = store.auditLogs.slice(0, 500);
  }
  return entry;
}

export function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}
