import { defineModel, LANGUAGES, requiredText, text } from './shared.ts';

/** The patient's id is their user id, so _id is also the reference to User. */
export const Patient = defineModel('Patient', 'patients', {
  id: { ...requiredText, ref: 'User' },
  fullName: text,
  age: { type: Number, min: 0, max: 125 },
  sex: { type: String, enum: ['male', 'female', 'other'] },
  bloodGroup: text,
  district: text,
  phone: text,
  heightCm: Number,
  weightKg: Number,
  allergies: [String],
  existingConditions: [String],
  emergencyContactName: text,
  emergencyContactPhone: text,
  doctorAccessConsent: { type: Boolean, required: true },
  shareReportsConsent: { type: Boolean, required: true },
  analyticsConsent: Boolean,
  language: { type: String, enum: LANGUAGES },
  photoUploadId: { type: String, ref: 'Upload' },
  updatedAt: text,
});
