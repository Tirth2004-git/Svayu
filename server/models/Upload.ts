import { defineModel, EXPIRES, patientRef, requiredText, text } from './shared.ts';

/** A private file in Cloudinary. Only its identifier is kept here, never a link anyone could open. */
export const Upload = defineModel(
  'Upload',
  'uploads',
  {
    id: requiredText,
    patientId: patientRef,
    kind: { type: String, enum: ['report', 'prescription', 'profile', 'attachment'], required: true },
    publicId: requiredText,
    resourceType: { type: String, enum: ['image', 'raw'], required: true },
    format: requiredText,
    mimeType: requiredText,
    bytes: { type: Number, required: true },
    fileName: text,
    createdAt: requiredText,
  },
  [[{ patientId: 1, createdAt: -1 }]],
);

/** Files still to be removed from Cloudinary. Holds no patient reference, so it can outlive an erased account. */
export const FileDeletion = defineModel(
  'FileDeletion',
  'file_deletions',
  { publicId: requiredText, resourceType: requiredText, attempts: Number, requestedAt: Date },
  [[{ requestedAt: 1 }]],
);

/** Server settings: the admin passcode hash and the encryption key check. */
export const Setting = defineModel('Setting', 'settings', { value: text, hash: text, salt: text, claimedAt: text }, [
  EXPIRES,
]);

/** Which records came from the JSON file, so that one deleted in the app later is never brought back. */
export const MigratedRecord = defineModel('MigratedRecord', 'migrated_records', {});
