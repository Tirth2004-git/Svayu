import { Schema } from 'mongoose';
import { defineModel, patientRef, requiredText, text } from './shared.ts';

const labTest = new Schema(
  {
    testName: text,
    result: text,
    numericValue: Number,
    unit: text,
    referenceRange: text,
    status: text,
    explanation: text,
  },
  { _id: false, strict: 'throw' },
);

export const MedicalReport = defineModel(
  'MedicalReport',
  'medical_reports',
  {
    id: requiredText,
    patientId: patientRef,
    uploadedAt: requiredText,
    reportDate: text,
    reportType: text,
    title: text,
    labName: text,
    fileName: text,
    mimeType: text,
    sourceNote: text,
    extractedFacts: [labTest],
    aiExplanation: text,
    comparisonNote: text,
    doctorQuestions: [String],
    uploadId: { type: String, ref: 'Upload' },
    doctorReviewStatus: { type: String, enum: ['not_reviewed', 'reviewed'] },
  },
  [[{ patientId: 1, uploadedAt: -1 }]],
);
