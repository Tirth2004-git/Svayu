import { Schema } from 'mongoose';
import { defineModel, patientRef, requiredText, text } from './shared.ts';

const ingredient = new Schema(
  {
    foodId: text,
    name: text,
    grams: Number,
    calories: Number,
    proteinG: Number,
    carbsG: Number,
    fatG: Number,
    fiberG: Number,
    calciumMg: Number,
    ironMg: Number,
    vitaminCMg: Number,
  },
  { _id: false, strict: 'throw' },
);

export const Recipe = defineModel(
  'Recipe',
  'custom_recipes',
  {
    id: requiredText,
    patientId: patientRef,
    name: text,
    servings: Number,
    totalWeightG: Number,
    ingredients: [ingredient],
    createdAt: text,
  },
  [[{ patientId: 1, seq: -1 }]],
);
