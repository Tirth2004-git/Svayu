import { defineModel, requiredText, text } from './shared.ts';

export const User = defineModel(
  'User',
  'users',
  {
    id: requiredText,
    email: requiredText,
    emailLookup: text, // Keyed hash of the email: finds an account without storing the address readably
    name: requiredText,
    role: { type: String, enum: ['user', 'doctor', 'super_admin'], required: true },
    accountStatus: { type: String, enum: ['active', 'disabled'] },
    passwordHash: requiredText,
    passwordSalt: requiredText,
    doctorStatus: { type: String, enum: ['pending', 'approved', 'rejected'] },
    registrationNumber: text,
    specialization: text,
    twoFactor: { secret: text, recoveryHashes: { type: [String], default: undefined }, enabledAt: text, lastStep: Number },
    emailVerifiedAt: text,
    emailCode: { hash: text, salt: text, expiresAt: text, attempts: Number, sentAt: text },
    resetSentAt: text,
    sessionVersion: { type: Number, min: 0 }, // Raising it will end every session of the account
    createdAt: requiredText,
  },
  [
    [{ emailLookup: 1 }, { unique: true, partialFilterExpression: { emailLookup: { $gte: '' } } }],
    [{ role: 1, doctorStatus: 1 }],
    [{ role: 1 }, { unique: true, partialFilterExpression: { role: 'super_admin' } }], // At most one
  ],
);
