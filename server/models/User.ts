import { defineModel, requiredText, text } from './shared.ts';

export const User = defineModel(
  'User',
  'users',
  {
    id: requiredText,
    email: requiredText,
    emailLookup: text, // Keyed hash of the email: finds an account without storing the address readably
    name: requiredText,
    role: { type: String, enum: ['patient', 'doctor', 'admin'], required: true },
    accountStatus: { type: String, enum: ['active', 'disabled'] },
    passwordHash: requiredText,
    passwordSalt: requiredText,
    doctorStatus: { type: String, enum: ['pending', 'approved', 'rejected'] },
    registrationNumber: text,
    sessionVersion: { type: Number, min: 0 }, // Raising it will end every session of the account
    createdAt: requiredText,
  },
  [
    [{ emailLookup: 1 }, { unique: true, partialFilterExpression: { emailLookup: { $gte: '' } } }],
    [{ role: 1, doctorStatus: 1 }],
  ],
);
