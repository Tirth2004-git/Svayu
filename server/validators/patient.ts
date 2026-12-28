import { z } from 'zod';

export const updateProfileSchema = z.object({
  fullName: z.string().max(120).optional(),
  age: z.number().min(0).max(125).optional(),
  sex: z.enum(['male', 'female', 'other']).optional(),
  bloodGroup: z.string().max(10).optional(),
  district: z.string().max(60).optional(),
  phone: z.string().max(24).optional(),
  heightCm: z.number().min(30).max(250).nullable().optional(),
  weightKg: z.number().min(1).max(350).nullable().optional(),
  allergies: z.array(z.string().max(80)).max(50).optional(),
  existingConditions: z.array(z.string().max(100)).max(50).optional(),
  emergencyContactName: z.string().max(100).optional(),
  emergencyContactPhone: z.string().max(24).optional(),
  doctorAccessConsent: z.boolean().optional(),
  shareReportsConsent: z.boolean().optional(),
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

export const grantDoctorSchema = z.object({ email: z.string().email().max(180) });
