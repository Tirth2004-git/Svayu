import { defineModel, patientRef, requiredText, text } from './shared.ts';

/** One reading per record. Blood pressure keeps systolic in value and diastolic in valueSecondary. */
export const Vital = defineModel(
  'Vital',
  'vitals',
  {
    id: requiredText,
    patientId: patientRef,
    type: {
      type: String,
      enum: ['heart_rate', 'blood_pressure', 'temperature', 'blood_glucose', 'weight', 'height', 'bmi', 'spo2'],
      required: true,
    },
    value: { type: Number, required: true },
    valueSecondary: Number,
    unit: text,
    measuredAt: requiredText,
    source: { type: String, enum: ['self_reported', 'doctor_entered', 'device'] },
    enteredBy: text,
    deviceName: text,
    context: text,
    notes: text,
    createdAt: text,
  },
  [[{ patientId: 1, measuredAt: -1 }]],
);
