import { defineModel, EXPIRES, requiredText, text } from './shared.ts';

/**
 * A registration that waits for the code sent to its email address. The id is a keyed hash of the
 * address, the code is kept only as a salted hash, and the person's details are encrypted in `sealed`.
 * MongoDB deletes the record when the registration was not finished in time.
 */
export const PendingRegistration = defineModel(
  'PendingRegistration',
  'pending_registrations',
  {
    ticketHash: requiredText, // Only the browser that started the registration holds the ticket
    codeHash: text,
    codeSalt: text,
    codeExpiresAt: Date,
    attempts: Number,
    sentAt: Date,
  },
  [EXPIRES],
);

/** How many emails were handed to the provider on one day (UTC). Holds no addresses. */
export const EmailCount = defineModel('EmailCount', 'email_counts', { count: Number }, [EXPIRES]);
