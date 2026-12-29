import type {
  DietReminderSchedule,
  NotificationPreferences,
  NutritionPreferences,
  PatientProfile,
  StoreData,
  WaterReminderConfig,
} from '../types.ts';
import { dateInTimezone } from '../utils/time.ts';
import { consentsOf } from './consents.ts';

/** Nothing is assumed about a new patient, and nothing is shared until they choose to. */
export function defaultProfile(patientId: string): PatientProfile {
  return {
    id: patientId,
    fullName: '',
    age: 0,
    sex: '',
    bloodGroup: '',
    district: '',
    phone: '',
    heightCm: null,
    weightKg: null,
    allergies: [],
    existingConditions: [],
    emergencyContactName: '',
    emergencyContactPhone: '',
    doctorAccessConsent: false,
    shareReportsConsent: false,
    shareSummariesConsent: false,
    shareVitalsConsent: false,
    shareMedicinesConsent: false,
    analyticsConsent: false,
    language: 'en',
    updatedAt: new Date().toISOString(),
  };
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

export function defaultNotificationPrefs(
  patientId: string,
  language: 'en' | 'gu' | 'hi' = 'en',
): NotificationPreferences {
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

// ---------- Filling in what a patient has not set yet ----------
/** Whole years since the birthday, by the date in India. */
export function ageOn(dateOfBirth: string, today = dateInTimezone('Asia/Kolkata')): number {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}

/** Earlier versions gave everyone this age and sex, so together they mean that nobody entered them. */
export const neverEntered = (profile: PatientProfile) =>
  !profile.dateOfBirth && profile.age === 34 && profile.sex === 'male';

/** Brings a stored profile up to date: today's age, and all five consent switches. */
export function refreshProfile(profile: PatientProfile): PatientProfile {
  if (profile.dateOfBirth) profile.age = ageOn(profile.dateOfBirth);
  // Earlier versions filled in the ambulance number, which is nobody's personal contact
  if (profile.emergencyContactPhone === '108') profile.emergencyContactPhone = '';
  return Object.assign(profile, consentsOf(profile));
}

export function ensureProfile(store: Pick<StoreData, 'patientProfiles'>, patientId: string): PatientProfile {
  if (!store.patientProfiles[patientId]) {
    store.patientProfiles[patientId] = defaultProfile(patientId);
  }
  return refreshProfile(store.patientProfiles[patientId]);
}

/** Everything ensurePatientReminders needs to have been loaded. */
export const REMINDER_SETTINGS = ['patientProfiles', 'dietReminders', 'waterConfigs', 'notificationPrefs'] as const;

export function ensurePatientReminders(store: Pick<StoreData, (typeof REMINDER_SETTINGS)[number]>, patientId: string) {
  const existingDiet = store.dietReminders.filter((d) => d.patientId === patientId);
  if (existingDiet.length === 0) {
    store.dietReminders.push(...defaultDietReminders(patientId));
  }
  if (!store.waterConfigs[patientId]) {
    store.waterConfigs[patientId] = defaultWaterConfig(patientId);
  }
  if (!store.notificationPrefs[patientId]) {
    const profile = ensureProfile(store, patientId);
    store.notificationPrefs[patientId] = defaultNotificationPrefs(patientId, profile.language || 'en');
  }
  return {
    dietReminders: store.dietReminders.filter((d) => d.patientId === patientId),
    waterConfig: store.waterConfigs[patientId],
    notificationPrefs: store.notificationPrefs[patientId],
  };
}

function defaultNutritionPrefs(patientId: string): NutritionPreferences {
  return {
    patientId,
    favouriteFoodIds: [],
    dislikedFoods: [],
    preferredFoods: [],
    dailyBudgetInr: 250,
    mealsPerDay: 5,
    updatedAt: new Date().toISOString(),
  };
}

export function ensureNutritionPrefs(
  store: { nutritionPrefs: Record<string, NutritionPreferences> },
  patientId: string,
): NutritionPreferences {
  if (!store.nutritionPrefs[patientId]) {
    store.nutritionPrefs[patientId] = defaultNutritionPrefs(patientId);
  }
  return store.nutritionPrefs[patientId];
}
