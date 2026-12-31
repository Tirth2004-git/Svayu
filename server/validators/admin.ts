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

export const hospitalIdSchema = z.string().regex(/^[\w-]{1,80}$/);

/** One or more numbers, such as "0278-2423250", "108" or "+91 79 1234 5678 / 079-22680074". */
function isPhone(text: string): boolean {
  return text.split(/[/,;]/).every((part) => {
    const digits = part.replace(/\D/g, '').length;
    return /^\s*\+?[\d\s().-]+$/.test(part) && digits >= 3 && digits <= 15;
  });
}

const entries = z.array(z.string().trim().min(1).max(120)).max(100);

/** Only the fields that change are sent, so an old entry with, say, no phone number can still be corrected bit by bit. */
export const updateHospitalSchema = z
  .strictObject({
    name: z.string().trim().min(2, 'Enter a name of 2 to 160 letters.').max(160),
    type: addHospitalSchema.shape.type,
    district: z.string().trim().min(2, 'Enter a district.').max(60),
    address: z.string().trim().min(4, 'Enter the full address.').max(240),
    phone: z.string().trim().max(40).refine(isPhone, 'Enter a valid phone number, such as 079-22680074.'),
    opdTimings: z.string().trim().min(2, 'Enter the OPD timings.').max(120),
    emergencyAvailable: z.boolean(),
    specialties: entries.min(1, 'Enter at least one specialty.'),
    departments: entries,
    doctors: entries,
    lat: z.number().min(-90, 'Latitude is between -90 and 90.').max(90, 'Latitude is between -90 and 90.').nullable(),
    lng: z.number().min(-180, 'Longitude is between -180 and 180.').max(180, 'Longitude is between -180 and 180.').nullable(),
    verificationStatus: verifyHospitalSchema.shape.status,
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Nothing was changed.');

export const DELETE_ALL_PHRASE = 'DELETE ALL HOSPITALS';
export const deleteAllHospitalsSchema = z.strictObject({
  confirmation: z.literal(DELETE_ALL_PHRASE),
  /** How many the admin was told would be deleted. */
  expectedCount: z.number().int().min(1),
});

export const importHospitalsSchema = z.object({
  csvText: z.string().min(10).max(2_000_000),
  defaultVerificationStatus: z.enum(['verified', 'pending', 'unverified']).default('pending'),
  updateDuplicates: z.boolean().default(false),
});

export const aiUsageSchema = z.object({ days: z.enum(['1', '7', '30', '90']).default('30') });
