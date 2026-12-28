import { defineModel, requiredText, text } from './shared.ts';

export const Hospital = defineModel(
  'Hospital',
  'hospitals',
  {
    id: requiredText,
    name: requiredText,
    type: {
      type: String,
      enum: ['Government', 'Private', 'Multispecialty', 'Super-specialty', 'Medical College', 'CHC', 'PHC'],
    },
    district: requiredText,
    address: text,
    phone: text,
    opdTimings: text,
    emergencyAvailable: Boolean,
    departments: [String],
    specialties: [String],
    doctors: [String],
    lat: Number,
    lng: Number,
    verificationStatus: { type: String, enum: ['verified', 'pending', 'unverified'], required: true },
    verifiedAt: text,
    sourceRef: text,
  },
  [[{ district: 1, verificationStatus: 1, name: 1 }], [{ verificationStatus: 1 }]],
);
