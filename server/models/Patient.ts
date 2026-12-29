import { Schema } from 'mongoose';
import { defineModel, LANGUAGES, requiredText, text } from './shared.ts';

/** Codes are those of the Local Government Directory. A part that was typed by hand has a name but no code. */
const Address = new Schema(
  {
    countryCode: requiredText,
    country: requiredText,
    stateCode: text,
    state: requiredText,
    districtCode: text,
    district: text,
    talukaCode: text,
    taluka: text,
    placeCode: text,
    place: requiredText,
    pincode: text,
    pincodeListed: Boolean, // False when no directory knows this PIN code
    postOffice: text,
    line: text,
  },
  { _id: false, strict: 'throw' },
);

const consent = { type: Boolean, required: true };

/** The patient's id is their user id, so _id is also the reference to User. Everything here is encrypted. */
export const Patient = defineModel('Patient', 'patients', {
  id: { ...requiredText, ref: 'User' },
  // Personal
  fullName: text,
  dateOfBirth: { type: String, match: /^(\d{4}-\d{2}-\d{2})?$/ },
  age: { type: Number, min: 0, max: 125 }, // Worked out from dateOfBirth when there is one
  sex: { type: String, enum: ['', 'male', 'female', 'other', 'prefer_not_to_say'] },
  photoUploadId: { type: String, ref: 'Upload' },
  // Contact
  phone: text,
  alternativePhone: text,
  address: Address,
  district: text,
  // Emergency contact
  emergencyContactName: text,
  emergencyContactRelationship: { type: String, enum: ['', 'father', 'mother', 'brother', 'sister', 'spouse', 'son', 'daughter', 'friend', 'other'] },
  emergencyContactPhone: text,
  emergencyContactPhone2: text,
  // Medical
  bloodGroup: text,
  heightCm: Number,
  weightKg: Number,
  allergies: [String],
  existingConditions: [String],
  previousSurgeries: [String],
  medicalNotes: text,
  // Consent. Older profiles have only the first two; see services/consents.ts
  doctorAccessConsent: consent,
  shareReportsConsent: consent,
  shareSummariesConsent: Boolean,
  shareVitalsConsent: Boolean,
  shareMedicinesConsent: Boolean,
  consentChangedAt: { type: Map, of: String },
  analyticsConsent: Boolean,
  language: { type: String, enum: LANGUAGES },
  updatedAt: text,
});
