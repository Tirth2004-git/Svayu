import { Schema } from 'mongoose';
import { defineModel, patientRef, requiredText, text } from './shared.ts';

const extractedMedicine = new Schema(
  { name: text, strength: text, prescribedDose: text, frequency: text, foodTiming: text, instructions: text },
  { _id: false, strict: 'throw' },
);

export const Prescription = defineModel(
  'Prescription',
  'prescriptions',
  {
    id: requiredText,
    patientId: patientRef,
    createdAt: requiredText,
    doctorName: text,
    medicines: [extractedMedicine],
    uploadId: { type: String, ref: 'Upload' },
    verificationStatus: { type: String, enum: ['unverified', 'confirmed_by_patient'], required: true },
  },
  [[{ patientId: 1, createdAt: -1 }]],
);
