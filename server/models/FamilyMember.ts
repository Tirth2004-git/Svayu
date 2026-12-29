import { Schema } from 'mongoose';
import {
  defineModel,
  EXPIRES,
  FOOD_TIMINGS,
  FREQUENCY_PRESETS,
  LANGUAGES,
  MEDICINE_FORMS,
  requiredText,
  text,
} from './shared.ts';

const group = { type: String, ref: 'Patient', required: true }; // The owner's patient id
const member = { type: String, ref: 'FamilyMember', required: true };

const consent = new Schema(
  {
    shareScheduleWithOwner: { type: Boolean, required: true },
    shareAdherenceReports: { type: Boolean, required: true },
    missedDoseAlertsToCaregivers: { type: Boolean, required: true },
    updatedAt: text,
  },
  { _id: false, strict: 'throw' },
);

export const FamilyMember = defineModel(
  'FamilyMember',
  'family_members',
  {
    id: requiredText,
    familyGroupId: group,
    ownerUserId: { type: String, ref: 'User' },
    linkedUserId: text,
    name: requiredText,
    relationship: text,
    contactType: { type: String, enum: ['phone', 'email'] }, // For 'email', the phone fields hold the email address
    phoneHash: requiredText,
    phoneLookup: text,
    phoneMasked: text,
    phoneEncrypted: text,
    role: { type: String, enum: ['family_member', 'caregiver'], required: true },
    status: { type: String, enum: ['invited', 'otp_verified', 'active', 'declined', 'revoked'], required: true },
    inviteCode: text,
    consent: { type: consent, required: true },
    language: { type: String, enum: LANGUAGES },
    timezone: text,
    createdAt: text,
    acceptedAt: text,
    revokedAt: text,
    sessionVersion: { type: Number, min: 0 },
  },
  [
    [{ familyGroupId: 1, status: 1 }],
    [{ phoneLookup: 1, status: 1 }],
    // One open invitation for a phone number in each family, even after a double tap
    [
      { familyGroupId: 1, phoneLookup: 1 },
      { unique: true, partialFilterExpression: { status: 'invited' } },
    ],
  ],
);

export const FamilyDevice = defineModel(
  'FamilyDevice',
  'family_devices',
  {
    id: requiredText,
    memberId: member,
    userId: text,
    label: text,
    platform: { type: String, enum: ['android', 'ios', 'web'] },
    pushTokenMasked: text,
    notificationsEnabled: Boolean,
    lastSeenAt: text,
    createdAt: text,
  },
  [[{ memberId: 1 }]],
);

export const FamilyMedicine = defineModel(
  'FamilyMedicine',
  'family_medicines',
  {
    id: requiredText,
    familyGroupId: group,
    memberId: member,
    name: requiredText,
    strength: text,
    medicineType: { type: String, enum: MEDICINE_FORMS },
    prescribedDose: text,
    frequencyPreset: { type: String, enum: FREQUENCY_PRESETS },
    reminderTimes: [String],
    foodTiming: { type: String, enum: FOOD_TIMINGS },
    startDate: text,
    endDate: text,
    prescribingDoctor: text,
    instructionsEncrypted: text,
    enabled: Boolean,
    paused: Boolean,
    discontinued: Boolean,
    createdByRole: text,
    createdAt: text,
    updatedAt: text,
  },
  [[{ familyGroupId: 1, seq: -1 }], [{ enabled: 1, paused: 1, discontinued: 1 }]],
);

export const FamilyDoseLog = defineModel(
  'FamilyDoseLog',
  'family_dose_logs',
  {
    id: requiredText,
    familyGroupId: group,
    memberId: member,
    medicineId: { type: String, ref: 'FamilyMedicine' },
    medicineName: text,
    prescribedDose: text,
    scheduledTime: text,
    date: text,
    status: { type: String, enum: ['taken', 'snoozed', 'skipped', 'missed', 'pending'] },
    snoozeMinutes: Number,
    snoozedUntil: text,
    acknowledgedByMemberId: text,
    noteEncrypted: text,
    loggedAt: text,
    answeredAt: text, // When the person answered, for answers sent late
  },
  [
    [{ familyGroupId: 1, date: -1 }],
    [
      { memberId: 1, medicineId: 1, date: 1, scheduledTime: 1 },
      { unique: true, partialFilterExpression: { scheduledTime: { $gte: '' } } },
    ],
  ],
);

export const FamilyDelivery = defineModel(
  'FamilyDelivery',
  'family_deliveries',
  {
    id: requiredText,
    dedupeKey: text,
    familyGroupId: group,
    memberId: member,
    targetRole: text,
    recipientLabel: text,
    medicineId: text,
    medicineName: text,
    prescribedDose: text,
    scheduledTime: text,
    date: text,
    kind: { type: String, enum: ['dose_reminder', 'caregiver_missed_alert', 'invitation'] },
    channel: text,
    status: text,
    deviceId: text,
    createdAt: text,
    deliveredAt: text,
    acknowledgedAt: text,
  },
  [
    [{ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $gte: '' } } }],
    [{ familyGroupId: 1, seq: -1 }],
    EXPIRES,
  ],
);
