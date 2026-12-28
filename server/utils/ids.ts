import crypto from 'crypto';

/** For example "med-3f9c1a7b2d4e6f80": the prefix says what it is, and the rest cannot be guessed. */
export function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(8).toString('hex')}`;
}
