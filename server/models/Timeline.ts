import { Schema } from 'mongoose';
import { defineModel, patientRef, requiredText, text } from './shared.ts';

const answer = new Schema({ question: text, answer: text }, { _id: false, strict: 'throw' });

export const SymptomRecord = defineModel(
  'SymptomRecord',
  'symptom_records',
  {
    id: requiredText,
    patientId: patientRef,
    createdAt: requiredText,
    symptoms: text,
    bodyLocation: text,
    duration: text,
    severity: { type: String, enum: ['mild', 'moderate', 'severe'] },
    associatedSymptoms: text,
    followUpAnswers: [answer],
    aiSummary: text,
    possibleConditions: [String],
    recommendedSpecialist: text,
    isEmergency: Boolean,
    helpful: Boolean,
  },
  [[{ patientId: 1, createdAt: -1 }]],
);

export const TimelineEvent = defineModel(
  'TimelineEvent',
  'timeline_events',
  {
    id: requiredText,
    patientId: patientRef,
    date: requiredText,
    category: { type: String, enum: ['symptom', 'report', 'medicine', 'vital', 'diet', 'doctor_visit'] },
    title: text,
    detail: text,
    source: text,
  },
  [[{ patientId: 1, date: -1 }]],
);
