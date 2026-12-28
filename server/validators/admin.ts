import { z } from 'zod';

export const reviewDoctorSchema = z.object({ status: z.enum(['approved', 'rejected']) });

export const verifyHospitalSchema = z.object({ status: z.enum(['verified', 'pending', 'unverified']) });

export const addHospitalSchema = z.object({
  name: z.string().min(2).max(160),
  type: z.enum(['Government', 'Private', 'Multispecialty', 'Super-specialty', 'Medical College', 'CHC', 'PHC']),
  district: z.string().min(2).max(60),
  address: z.string().min(4).max(240),
  phone: z.string().min(5).max(40),
  opdTimings: z.string().default('Mon-Sat 9:00 AM - 1:00 PM'),
  emergencyAvailable: z.boolean().default(true),
  specialties: z.array(z.string()).min(1),
});

export const importHospitalsSchema = z.object({
  csvText: z.string().min(10).max(2_000_000),
  defaultVerificationStatus: z.enum(['verified', 'pending', 'unverified']).default('pending'),
  updateDuplicates: z.boolean().default(false),
});
