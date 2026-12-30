import { defineModel, EXPIRES, requiredText, text } from './shared.ts';

/**
 * A device where somebody is signed in. No token is stored, only how often the refresh token was replaced.
 * Signing out deletes the record. `expireAt` is the end of the session, however much it is used.
 */
export const Session = defineModel(
  'Session',
  'sessions',
  {
    userId: requiredText,
    audience: { type: String, enum: ['patient', 'doctor', 'admin', 'family'] },
    device: requiredText,
    createdAt: requiredText,
    lastSeenAt: requiredText,
    remember: Boolean,
    generation: Number,
    rotatedAt: Number,
    sessionVersion: Number, // Must equal the account's own number
    passcodeMark: text, // Only on admin sessions from before there was an admin account. They no longer work
    memberId: text, // Family
  },
  [[{ userId: 1 }], EXPIRES],
);
