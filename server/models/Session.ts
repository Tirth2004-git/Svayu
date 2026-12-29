import { defineModel, EXPIRES, requiredText } from './shared.ts';

/** A device where a patient or doctor is signed in. The session token itself is never stored. */
export const Session = defineModel(
  'Session',
  'sessions',
  { userId: requiredText, device: requiredText, createdAt: requiredText, lastSeenAt: requiredText },
  [[{ userId: 1 }], EXPIRES],
);
