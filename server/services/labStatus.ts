type LabStatus = 'normal' | 'high' | 'low' | 'borderline' | 'unknown';

const NUMBER = '(\\d+(?:\\.\\d+)?)';
const BETWEEN = new RegExp(`^\\D*?${NUMBER}\\s*(?:-|–|—|to)\\s*${NUMBER}\\D*$`, 'i');
const BELOW = new RegExp(`^\\s*(?:<|≤|up\\s*to|less\\s+than|below|under)\\s*=?\\s*${NUMBER}\\D*$`, 'i');
const ABOVE = new RegExp(`^\\s*(?:>|≥|more\\s+than|greater\\s+than|above|over)\\s*=?\\s*${NUMBER}\\D*$`, 'i');

// Units such as "10^3/µL" contain numbers of their own, and Indian reports write 1,50,000
const clean = (text: string) => text.replace(/(\d),(?=\d)/g, '$1').replace(/x?\s*10\s*[\^*]\s*\d+/gi, '').trim();

/**
 * Compares a result with the range printed on the report. Null when that cannot be done safely, for
 * example with separate ranges for men and women, or a range that is written in another unit.
 */
export function compareWithRange(result: string, range: string): 'normal' | 'high' | 'low' | null {
  const value = clean(result).match(/^(\d+(?:\.\d+)?)(?![\d.]|\s*[-–/:]\s*\d)/)?.[1];
  if (value === undefined) return null;
  const v = Number(value);
  const text = clean(range);
  const between = text.match(BETWEEN);
  const min = between ? Number(between[1]) : Number(text.match(ABOVE)?.[1] ?? NaN);
  const max = between ? Number(between[2]) : Number(text.match(BELOW)?.[1] ?? NaN);
  if ((Number.isNaN(min) && Number.isNaN(max)) || min > max) return null;
  const limit = Number.isNaN(max) ? min : max;
  if (v > 0 && limit > 0 && (v / limit > 100 || limit / v > 100)) return null; // 250000 against "1.5-4.5"
  if (v < min) return 'low';
  if (v > max) return 'high';
  return 'normal';
}

/** High or low is calculated here, because an AI can compare numbers wrongly. */
export function checkedStatus(fact: { result: string; referenceRange: string; status: LabStatus }): LabStatus {
  if (!/\d/.test(fact.referenceRange ?? '')) return /\d/.test(fact.result) ? 'unknown' : fact.status;
  const calculated = compareWithRange(fact.result, fact.referenceRange);
  if (!calculated) return fact.status;
  return calculated === 'normal' && fact.status === 'borderline' ? 'borderline' : calculated;
}
