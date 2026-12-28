import { z } from 'zod';

export const searchHospitalsSchema = z.object({
  q: z.string().max(200).default(''),
  district: z.string().max(60).default('all'),
  specialty: z.string().max(100).default('all'),
  type: z.string().max(60).default('all'),
  verifiedOnly: z.string().default('false'),
  // Without a limit the whole matching list is returned, as the app expects
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).default(0),
});
