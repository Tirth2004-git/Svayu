import { defineModel, LANGUAGES, MEAL_REMINDERS, patientRef, requiredText, text } from './shared.ts';

// Medicine reminder times live on the medicine itself (Medicine.reminderTimes)

export const DietReminder = defineModel(
  'DietReminder',
  'diet_reminders',
  {
    id: requiredText,
    patientId: patientRef,
    mealType: { type: String, enum: MEAL_REMINDERS, required: true },
    label: text,
    time: text,
    recommendedFood: text,
    useDietPlanFood: Boolean,
    enabled: Boolean,
    snoozeMinutes: Number,
    updatedAt: text,
  },
  [[{ patientId: 1, enabled: 1, time: 1 }]],
);

export const DietReminderLog = defineModel(
  'DietReminderLog',
  'diet_reminder_logs',
  {
    id: requiredText,
    patientId: patientRef,
    reminderId: { type: String, ref: 'DietReminder', required: true },
    mealType: { type: String, enum: MEAL_REMINDERS },
    label: text,
    reminderTime: text,
    date: requiredText,
    status: { type: String, enum: ['completed', 'skipped', 'snoozed', 'missed', 'pending'], required: true },
    snoozedUntil: text,
    snoozeMinutes: Number,
    note: text,
    loggedAt: text,
    answeredAt: text, // When the person answered, for answers sent late
  },
  [[{ patientId: 1, date: -1, reminderId: 1 }, { unique: true }]],
);

export const WaterConfig = defineModel('WaterConfig', 'water_configs', {
  patientId: patientRef,
  enabled: Boolean,
  intervalMinutes: Number,
  startTime: text,
  endTime: text,
  dailyGoalGlasses: Number,
  glassMl: Number,
  updatedAt: text,
});

export const WaterLog = defineModel(
  'WaterLog',
  'water_logs',
  {
    id: requiredText,
    patientId: patientRef,
    date: requiredText,
    scheduledTime: requiredText,
    status: { type: String, enum: ['completed', 'skipped', 'snoozed', 'missed'], required: true },
    snoozedUntil: text,
    snoozeMinutes: Number,
    loggedAt: text,
    answeredAt: text, // When the person answered, for answers sent late
  },
  [[{ patientId: 1, date: -1, scheduledTime: 1 }, { unique: true }]],
);

export const NotificationPreference = defineModel('NotificationPreference', 'notification_preferences', {
  patientId: patientRef,
  medicineChannelEnabled: Boolean,
  dietChannelEnabled: Boolean,
  waterChannelEnabled: Boolean,
  medicineSound: text,
  dietSound: text,
  waterSound: text,
  vibrationEnabled: Boolean,
  voiceEnabled: Boolean,
  missedAlertAfterMinutes: Number,
  defaultSnoozeMinutes: Number,
  timezone: text,
  language: { type: String, enum: LANGUAGES },
  updatedAt: text,
});
