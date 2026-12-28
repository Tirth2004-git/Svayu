import { defineModel, EXPIRES, requiredText, text } from './shared.ts';

/** Only a salted hash of the code is kept, and MongoDB deletes the record a day after it expires. */
export const OTP = defineModel(
  'OTP',
  'otps',
  {
    id: requiredText,
    memberId: { type: String, ref: 'FamilyMember', required: true },
    phoneHash: text,
    phoneLookup: text, // Keyed hash, for counting the codes sent to one number
    codeHash: requiredText,
    codeSalt: requiredText,
    expiresAt: requiredText,
    attempts: { type: Number, min: 0 },
    maxAttempts: Number,
    used: { type: Boolean, required: true },
    createdAt: text,
  },
  [[{ memberId: 1, used: 1, seq: -1 }], EXPIRES],
);
