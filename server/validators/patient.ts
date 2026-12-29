import { z } from 'zod';
import { dateInTimezone } from '../utils/time.ts';
import { day } from './common.ts';

/** Stored as ten digits. Empty clears the number. */
const indianMobile = z
  .string()
  .max(24)
  .transform((text) => text.replace(/[\s()-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, ''))
  .refine((digits) => digits !== '108', '108 is the ambulance helpline, not a personal contact.')
  .refine((digits) => digits === '' || /^[6-9]\d{9}$/.test(digits), 'Enter a 10-digit Indian mobile number.');

const dateOfBirth = day.refine((date) => {
  const today = dateInTimezone('Asia/Kolkata');
  return date <= today && Number(today.slice(0, 4)) - Number(date.slice(0, 4)) <= 120;
}, 'Enter a real date of birth that is not in the future.');

const place = z.string().trim().max(100).default('');
const code = z.string().max(12).default('');
const addressSchema = z.object({
  countryCode: z.string().length(2),
  stateCode: code,
  districtCode: code,
  talukaCode: code,
  placeCode: code,
  // Used for parts typed by hand. Where there is a code, the name comes from it
  state: place,
  district: place,
  taluka: place,
  place,
  pincode: z.string().trim().max(12).default(''),
  postOffice: place,
  line: z.string().trim().max(300).default(''),
});
export type AddressInput = z.infer<typeof addressSchema>;

const entries = (length: number) => z.array(z.string().trim().min(1).max(length)).max(50);

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(1, 'Please enter your name.').max(120).optional(),
  // There is no age here: it is worked out from the date of birth
  dateOfBirth: z.union([dateOfBirth, z.literal('')]).optional(),
  sex: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).optional(),
  bloodGroup: z.enum(['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'], 'Choose a blood group from the list.').optional(),
  district: z.string().max(60).optional(),
  phone: indianMobile.optional(),
  alternativePhone: indianMobile.optional(),
  address: addressSchema.nullable().optional(), // null removes it
  heightCm: z.number().min(30).max(250).nullable().optional(),
  weightKg: z.number().min(1).max(350).nullable().optional(),
  allergies: entries(80).optional(),
  existingConditions: entries(100).optional(),
  previousSurgeries: entries(150).optional(),
  medicalNotes: z.string().max(2000).optional(),
  emergencyContactName: z.string().max(100).optional(),
  emergencyContactRelationship: z.enum(['', 'father', 'mother', 'brother', 'sister', 'spouse', 'son', 'daughter', 'friend', 'other']).optional(),
  emergencyContactPhone: indianMobile.optional(),
  emergencyContactPhone2: indianMobile.optional(),
  doctorAccessConsent: z.boolean().optional(),
  shareReportsConsent: z.boolean().optional(),
  shareSummariesConsent: z.boolean().optional(),
  shareVitalsConsent: z.boolean().optional(),
  shareMedicinesConsent: z.boolean().optional(),
  analyticsConsent: z.boolean().optional(),
  language: z.enum(['en', 'gu', 'hi']).optional(),
});

/** Histories that can be read a page at a time, by the name used in the address. */
export const PAGED = {
  symptoms: 'symptomHistory',
  reports: 'medicalReports',
  'medicine-logs': 'medicationLogs',
  'food-logs': 'foodLogs',
  'diet-plans': 'dietPlans',
  vitals: 'vitals',
  timeline: 'timelineEvents',
  summaries: 'doctorSummaries',
  prescriptions: 'prescriptions',
} as const;

export const pageOfRecordsSchema = z
  .object({
    kind: z.enum(Object.keys(PAGED) as [keyof typeof PAGED]),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  });

const permissions = z.object({
  summaries: z.boolean(),
  reports: z.boolean(),
  vitals: z.boolean(),
  medicines: z.boolean(),
});

export const doctorPermissionsSchema = z.object({
  permissions,
  /** Also turns on the general switches these records need. The patient is told so before confirming. */
  switchOnConsents: z.boolean().default(false),
});

export const grantDoctorSchema = doctorPermissionsSchema.extend({
  email: z.string().trim().email().max(180),
  permissions: permissions.default({ summaries: true, reports: true, vitals: true, medicines: true }),
});
