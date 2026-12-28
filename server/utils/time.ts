export const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function dateInTimezone(tz: string, at = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

export function dayBefore(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
}

/** The last `days` dates in a timezone, oldest first, ending today. */
export function lastDates(tz: string, days: number): string[] {
  return Array.from({ length: days }, (_, i) => dateInTimezone(tz, new Date(Date.now() - (days - 1 - i) * DAY_MS)));
}

/** A date safely before `days` ago in every timezone, for narrowing a database search. */
export function daysAgo(days: number): string {
  return new Date(Date.now() - (days + 1) * DAY_MS).toISOString().slice(0, 10);
}

export function slotFromTime(hhmm: string): 'morning' | 'afternoon' | 'evening' | 'night' {
  const hour = Number((hhmm || '08:00').split(':')[0]);
  if (hour >= 4 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}
