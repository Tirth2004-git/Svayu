import {
  defineModel,
  FOOD_TIMINGS,
  FREQUENCY_PRESETS,
  MEDICINE_FORMS,
  patientRef,
  requiredText,
  SLOTS,
  text,
} from './shared.ts';

export const Medicine = defineModel(
  'Medicine',
  'medicines',
  {
    id: requiredText,
    patientId: patientRef,
    name: requiredText,
    genericName: text,
    medicineType: { type: String, enum: MEDICINE_FORMS },
    strength: text,
    prescribedDose: text,
    frequency: text,
    frequencyPreset: { type: String, enum: FREQUENCY_PRESETS },
    slots: [{ type: String, enum: SLOTS }],
    reminderTimes: [String],
    foodTiming: { type: String, enum: FOOD_TIMINGS },
    startDate: text,
    endDate: text,
    prescribingDoctor: text,
    instructions: text,
    enabled: Boolean,
    paused: Boolean,
    discontinued: Boolean,
    active: Boolean,
    prescriptionId: { type: String, ref: 'Prescription' },
    createdAt: text,
  },
  [[{ patientId: 1, seq: -1 }]],
);

export const MedicationLog = defineModel(
  'MedicationLog',
  'medication_logs',
  {
    id: requiredText,
    patientId: patientRef,
    medicineId: { type: String, ref: 'Medicine', required: true },
    medicineName: text,
    slot: { type: String, enum: SLOTS },
    reminderTime: text,
    status: { type: String, enum: ['taken', 'missed', 'skipped_instructed', 'delayed', 'pending'], required: true },
    snoozedUntil: text,
    snoozeMinutes: Number,
    loggedAt: text,
    answeredAt: text, // When the person answered, for answers sent late
    date: requiredText,
    note: text,
  },
  [
    [{ patientId: 1, date: -1, status: 1 }],
    // One answer per dose, even when two devices report it at the same moment
    [
      { patientId: 1, medicineId: 1, date: 1, reminderTime: 1 },
      { unique: true, partialFilterExpression: { reminderTime: { $gte: '' } } },
    ],
  ],
);

/** Public drug information. Contains nothing about any patient. */
export const MedicineReference = defineModel('MedicineReference', 'medicine_references', {
  id: requiredText,
  name: requiredText,
  genericName: text,
  system: { type: String, enum: ['allopathic', 'ayurvedic', 'homeopathic', 'generic'] },
  evidenceLevel: { type: String, enum: ['evidence_supported', 'traditional_limited_evidence'] },
  drugClass: text,
  indications: text,
  contraindications: text,
  sideEffects: text,
  interactions: text,
  precautions: text,
  verified: Boolean,
});
