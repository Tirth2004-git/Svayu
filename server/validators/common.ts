import { z } from 'zod';
import { HHMM, ISO_DATE } from '../utils/time.ts';

const DAY_MS = 86_400_000;

/** A time of day, 00:00 to 23:59. */
export const timeOfDay = z.string().regex(HHMM);

/** A day that exists: 2026-02-30 is refused. */
export const day = z
  .string()
  .regex(ISO_DATE)
  .refine((text) => {
    const date = new Date(`${text}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
  });
export const dayOrEmpty = z.union([day, z.literal('')]);

/** A date and time. */
export const moment = z
  .string()
  .max(40)
  .regex(/^\d{4}-\d{2}-\d{2}(T|$)/)
  .refine((text) => !Number.isNaN(Date.parse(text)));

/** When something was measured. A day of slack allows for device clocks that are a little fast. */
export const pastMoment = moment.refine((text) => Date.parse(text) <= Date.now() + DAY_MS);

export const timezone = z
  .string()
  .max(60)
  .refine((name) => {
    try {
      return Boolean(new Intl.DateTimeFormat('en', { timeZone: name }));
    } catch {
      return false;
    }
  });
