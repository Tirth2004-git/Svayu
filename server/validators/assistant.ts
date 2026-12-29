import { z } from 'zod';

const common = {
  language: z.enum(['en', 'gu', 'hi']).default('en'),
  message: z.string().trim().min(1).max(2000),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) })).default([]),
  forceAnalysis: z.boolean().optional(),
};

/** What was chosen and typed in the form. */
const manualSchema = z.object({
  ...common,
  inputMode: z.literal('manual').default('manual'),
  // Left out means the patient did not say, which is not the same as "mild"
  bodyLocation: z.string().max(100).default(''),
  duration: z.string().max(100).default(''),
  severity: z.enum(['mild', 'moderate', 'severe']).optional(),
  /** What the patient chose on the scale from 1 to 10, when they used it. */
  severityScore: z.number().int().min(1).max(10).optional(),
  associatedSymptoms: z.string().max(500).default(''),
  age: z.number().int().min(0).max(120).optional(),
  riskFactors: z.string().max(500).default(''),
  imageBase64: z.string().max(10_000_000).optional(),
  mimeType: z.string().max(80).optional(),
});

/** Only what was said. Form fields sent along by mistake are dropped here, so they can never reach the AI. */
const voiceSchema = z.object({ ...common, inputMode: z.literal('voice') }).transform((spoken) => ({
  ...spoken,
  bodyLocation: '',
  duration: '',
  severity: undefined,
  severityScore: undefined,
  associatedSymptoms: '',
  age: undefined,
  riskFactors: '',
  imageBase64: undefined,
  mimeType: undefined,
}));

export const assistantRequestSchema = z.union([voiceSchema, manualSchema]);

export const feedbackSchema = z.object({ helpful: z.boolean().nullable() });
