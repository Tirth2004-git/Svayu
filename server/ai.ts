import { GoogleGenAI } from '@google/genai';
import { selectRelevantFoodsFromDB } from './nutritionDb.ts';
import type {
  DietPlanDay,
  DietPlanWeek,
  DiseaseGuidance,
  FoodItem,
  FrequencyPreset,
  KidneyContext,
  Language,
  MealReminderType,
  MedicineFormType,
  MedicineReference,
  RecommendedFoodRef,
  ShoppingListItem,
  VitalRecord,
} from './types.ts';

function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const LANG_LABEL: Record<Language, string> = {
  en: 'English',
  gu: 'Gujarati (ગુજરાતી script, simple everyday language)',
  hi: 'Hindi (हिन्दी Devanagari script, simple everyday language)',
};

// Immediate deterministic emergency detection across English, Gujarati, and Hindi
const EMERGENCY_PATTERNS = [
  /severe chest pain/i,
  /chest pain/i,
  /chest tightness/i,
  /crushing chest/i,
  /difficulty breathing/i,
  /can'?t breathe/i,
  /shortness of breath/i,
  /stroke/i,
  /face droop/i,
  /slurred speech/i,
  /one[- ]side weakness/i,
  /unconscious/i,
  /fainted/i,
  /not waking/i,
  /severe bleeding/i,
  /heavy bleeding/i,
  /anaphylaxis/i,
  /throat swelling/i,
  /severe allergic/i,
  /seizure/i,
  /heart attack/i,
  /suicid/i,
  // Gujarati
  /છાતીમાં\s*(તીવ્ર\s*)?દુખાવો/,
  /શ્વાસ\s*(લેવામાં\s*)?(તકલીફ|નથી)/,
  /બેભાન/,
  /લકવો/,
  /વધારે\s*લોહી/,
  /ખૂબ\s*લોહી/,
  /ગળું\s*સૂજ/,
  /આંચકી/,
  // Hindi
  /सीने में\s*(तेज\s*)?दर्द/,
  /सांस\s*(लेने में\s*)?(तकलीफ|नहीं|कठिनाई)/,
  /बेहोश/,
  /लकवा/,
  /ज्यादा खून/,
  /तेज रक्तस्राव/,
  /गले में सूजन/,
  /दौरा पड़/,
];

export function detectEmergencySymptom(text: string): { isEmergency: boolean; reason: string } {
  const normalized = text.trim();
  for (const pattern of EMERGENCY_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        isEmergency: true,
        reason: normalized,
      };
    }
  }
  return { isEmergency: false, reason: '' };
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const cleaned = raw
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export interface AssistantTurnInput {
  language: Language;
  message: string;
  bodyLocation: string;
  duration: string;
  severity: string;
  associatedSymptoms: string;
  existingConditions: string[];
  currentMedications: string[];
  allergies: string[];
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  forceAnalysis?: boolean;
  imageBase64?: string;
  mimeType?: string;
  medicineReference?: MedicineReference[];
  foodDatabase?: FoodItem[];
}

export interface SuggestedMedicine {
  name: string;
  genericName: string;
  medicineType: MedicineFormType;
  strength: string;
  typicalDose: string;
  frequencyPreset: FrequencyPreset;
  reminderTimes: string[];
  foodTiming: 'before_food' | 'after_food' | 'with_food';
  purpose: string;
  precautions: string;
  consultDoctorNote: string;
  system: 'allopathic' | 'generic' | 'ayurvedic' | 'homeopathic';
  otcOrRx: 'OTC' | 'Rx';
  referenceMatched: boolean;
}

export interface SuggestedNutritionMeal {
  mealType: MealReminderType;
  suggestedTime: string;
  foodName: string;
  reason: string;
  keyNutrients: string;
}

export interface SuggestedNutrition {
  summary: string;
  avoidFoods: string[];
  meals: SuggestedNutritionMeal[];
}

export interface AssistantResponse {
  stage: 'followup' | 'analysis' | 'emergency';
  reply: string;
  followUpQuestions: string[];
  possibleConditions: Array<{ name: string; why: string; urgency: 'routine' | 'soon' | 'urgent' }>;
  causesAndRiskFactors: string[];
  warningSigns: string[];
  recommendedTests: string[];
  imagingNeeds: string;
  recommendedSpecialist: string;
  clinicalManagement: string[];
  suggestedMedicines: SuggestedMedicine[];
  suggestedNutrition: SuggestedNutrition;
  homeCare: {
    doList: string[];
    avoidList: string[];
    hydrationAndRest: string;
    whenNotEnough: string;
  };
  treatmentSystems: {
    evidenceSupported: string;
    traditionalLimitedEvidence: string;
  };
  disclaimer: string;
}

const VALID_HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export async function runMedicalAssistant(input: AssistantTurnInput): Promise<AssistantResponse> {
  const ai = getAIClient();
  const userTurns = input.history.filter((m) => m.role === 'user').length + 1;
  const shouldAnalyze = Boolean(input.forceAnalysis) || userTurns >= 2;

  const medicineRefList = input.medicineReference || [];
  const compactMedicineRefs = medicineRefList
    .slice(0, 40)
    .map(
      (m) =>
        `${m.name} (${m.genericName}) | ${m.system} | ${m.drugClass} | Indications: ${m.indications} | Precautions: ${m.precautions} | Contraindications: ${m.contraindications} | Interactions: ${m.interactions}`
    )
    .join('\n');

  const foodDb = input.foodDatabase || [];
  const relevantFoods =
    foodDb.length > 0
      ? selectRelevantFoodsFromDB({
          foods: foodDb,
          dietType: 'veg',
          condition: `${input.message} ${input.bodyLocation} ${input.associatedSymptoms} ${input.existingConditions.join(' ')}`,
          goal: 'recovery and symptom relief',
          allergies: input.allergies,
          maxItems: 30,
        })
      : [];

  const compactFoodsTable = relevantFoods
    .map((f) => {
      const ca = f.calciumMg ?? 0;
      const fe = f.ironMg ?? 0;
      const vc = f.vitaminCMg ?? 0;
      return `${f.code || f.id} | ${f.name}${f.regionalNames ? ` (${f.regionalNames.split('/')[0].trim()})` : ''} | ${f.category} | ${f.calories}kcal | P:${f.proteinG}g C:${f.carbsG}g F:${f.fatG}g Fib:${f.fiberG}g | Ca:${ca}mg Fe:${fe}mg VitC:${vc}mg`;
    })
    .join('\n');

  const langText = LANG_LABEL[input.language];
  const systemInstruction = `You are Svayu's medical education and triage assistant for patients in Gujarat, India.
Respond strictly in ${langText}. Use simple, warm, clear words that even a non-technical or rural family member can understand.

SAFETY RULES (NON-NEGOTIABLE):
1. NEVER diagnose a disease with certainty. Always say "possible conditions", never "you have X".
2. ALWAYS clearly advise the patient to CONSULT A QUALIFIED DOCTOR FIRST before taking any medicine — present suggestedMedicines strictly as reference options based on verified clinical data and Svayu's reference catalog, NOT as a confirmed prescription.
3. Factor in the patient's listed allergies, existing conditions, and current medications in every precaution note.
4. Clearly separate evidence-supported medical information (allopathic/generic clinical care) from traditional/limited-evidence information (Ayurvedic/Homeopathic).
5. If the patient reports life-threatening red flags (severe chest pain, difficulty breathing, stroke signs, unconsciousness, severe bleeding, severe allergic reaction), immediately set stage="emergency".
6. If stage="followup" (when information is incomplete and forceAnalysis is false), ask 3 to 4 crisp, helpful follow-up questions covering pain location, onset/duration, continuous vs intermittent, triggers/relief, associated symptoms, past history, current medicines, or allergies. Do NOT jump to a disease conclusion yet! Keep suggestedMedicines=[] and suggestedNutrition={summary:"",avoidFoods:[],meals:[]} when stage="followup" or "emergency".
7. If stage="analysis" (once enough information is gathered):
   - Fill out possibleConditions, causesAndRiskFactors, warningSigns, recommendedTests, imagingNeeds, recommendedSpecialist, clinicalManagement, homeCare, and treatmentSystems clearly.
   - Fill out suggestedMedicines with 2 to 4 best-suitable, realistic standard medicine options commonly considered by doctors in India for these possible conditions (prioritizing matches from the provided SVAYU MEDICINE REFERENCE list when relevant, and setting referenceMatched=true when matched). Include realistic genericName, medicineType, adult reference strength, typicalDose, frequencyPreset, exact reminderTimes in 24-hour "HH:mm" format (e.g., ["08:00","20:00"]), foodTiming ("before_food" | "after_food" | "with_food"), purpose, precautions, otcOrRx ("OTC" | "Rx"), system, and a clear consultDoctorNote stating to confirm with a doctor first. Never invent unsafe doses or pediatric prescriptions.
   - Fill out suggestedNutrition using REAL foods directly from the provided INDIAN NUTRITION DATABASE below (do not invent fake nutrient values). Provide a concise summary, avoidFoods (2 to 5 foods to limit/avoid), and 5 to 7 meal slots across "early_water", "breakfast", "mid_morning", "lunch", "evening_snack", "dinner", "bedtime" with realistic 24-hour suggestedTime ("HH:mm"), foodName (using realistic Indian/Gujarati combinations naming the real database foods), reason, and keyNutrients.`;

  const promptContext = JSON.stringify({
    stageInstruction: shouldAnalyze
      ? 'Enough context may now exist; provide structured analysis (stage="analysis") including suggestedMedicines and suggestedNutrition unless life-threatening (stage="emergency").'
      : 'First turn with partial information: ask focused follow-up questions (stage="followup") unless life-threatening (stage="emergency").',
    patientContext: {
      bodyLocation: input.bodyLocation,
      duration: input.duration,
      severity: input.severity,
      associatedSymptoms: input.associatedSymptoms,
      existingConditions: input.existingConditions,
      currentMedications: input.currentMedications,
      allergies: input.allergies,
    },
    conversationHistory: input.history.slice(-8),
    latestMessage: input.message,
    svayuMedicineReference: compactMedicineRefs || 'No local medicine reference entries provided.',
    indianNutritionDatabase: compactFoodsTable || 'No local nutrition DB entries provided.',
  });

  const assistantBlocks: Array<
    { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (input.imageBase64 && input.mimeType && input.mimeType.startsWith('image/')) {
    const cleanB64 = input.imageBase64.includes(',')
      ? input.imageBase64.split(',')[1]
      : input.imageBase64;
    assistantBlocks.push({ type: 'image', mime_type: input.mimeType, data: cleanB64 });
  }
  assistantBlocks.push({ type: 'text', text: promptContext });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: assistantBlocks,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          stage: { type: 'string', enum: ['followup', 'analysis', 'emergency'] },
          reply: { type: 'string' },
          followUpQuestions: { type: 'array', items: { type: 'string' } },
          possibleConditions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                why: { type: 'string' },
                urgency: { type: 'string', enum: ['routine', 'soon', 'urgent'] },
              },
              required: ['name', 'why', 'urgency'],
            },
          },
          causesAndRiskFactors: { type: 'array', items: { type: 'string' } },
          warningSigns: { type: 'array', items: { type: 'string' } },
          recommendedTests: { type: 'array', items: { type: 'string' } },
          imagingNeeds: { type: 'string' },
          recommendedSpecialist: { type: 'string' },
          clinicalManagement: { type: 'array', items: { type: 'string' } },
          suggestedMedicines: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                genericName: { type: 'string' },
                medicineType: {
                  type: 'string',
                  enum: ['tablet', 'capsule', 'syrup', 'drops', 'injection', 'inhaler', 'powder', 'ointment', 'other'],
                },
                strength: { type: 'string' },
                typicalDose: { type: 'string' },
                frequencyPreset: { type: 'string', enum: ['once', 'twice', 'thrice', 'four', 'custom'] },
                reminderTimes: { type: 'array', items: { type: 'string' } },
                foodTiming: { type: 'string', enum: ['before_food', 'after_food', 'with_food'] },
                purpose: { type: 'string' },
                precautions: { type: 'string' },
                consultDoctorNote: { type: 'string' },
                system: { type: 'string', enum: ['allopathic', 'generic', 'ayurvedic', 'homeopathic'] },
                otcOrRx: { type: 'string', enum: ['OTC', 'Rx'] },
                referenceMatched: { type: 'boolean' },
              },
              required: [
                'name',
                'genericName',
                'medicineType',
                'strength',
                'typicalDose',
                'frequencyPreset',
                'reminderTimes',
                'foodTiming',
                'purpose',
                'precautions',
                'consultDoctorNote',
                'system',
                'otcOrRx',
                'referenceMatched',
              ],
            },
          },
          suggestedNutrition: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              avoidFoods: { type: 'array', items: { type: 'string' } },
              meals: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    mealType: {
                      type: 'string',
                      enum: ['early_water', 'breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner', 'bedtime'],
                    },
                    suggestedTime: { type: 'string' },
                    foodName: { type: 'string' },
                    reason: { type: 'string' },
                    keyNutrients: { type: 'string' },
                  },
                  required: ['mealType', 'suggestedTime', 'foodName', 'reason', 'keyNutrients'],
                },
              },
            },
            required: ['summary', 'avoidFoods', 'meals'],
          },
          homeCare: {
            type: 'object',
            properties: {
              doList: { type: 'array', items: { type: 'string' } },
              avoidList: { type: 'array', items: { type: 'string' } },
              hydrationAndRest: { type: 'string' },
              whenNotEnough: { type: 'string' },
            },
            required: ['doList', 'avoidList', 'hydrationAndRest', 'whenNotEnough'],
          },
          treatmentSystems: {
            type: 'object',
            properties: {
              evidenceSupported: { type: 'string' },
              traditionalLimitedEvidence: { type: 'string' },
            },
            required: ['evidenceSupported', 'traditionalLimitedEvidence'],
          },
          disclaimer: { type: 'string' },
        },
        required: [
          'stage',
          'reply',
          'followUpQuestions',
          'possibleConditions',
          'causesAndRiskFactors',
          'warningSigns',
          'recommendedTests',
          'imagingNeeds',
          'recommendedSpecialist',
          'clinicalManagement',
          'suggestedMedicines',
          'suggestedNutrition',
          'homeCare',
          'treatmentSystems',
          'disclaimer',
        ],
      },
    },
  });

  const parsed = safeParseJson<AssistantResponse | null>(interaction.output_text, null);
  if (!parsed) {
    throw new Error('Could not parse AI medical assistant response');
  }

  // Normalize suggested medicines & nutrition defensively
  const refNamesLower = new Set(
    medicineRefList.flatMap((m) => [m.name.toLowerCase(), m.genericName.toLowerCase()])
  );
  const normalizedMeds: SuggestedMedicine[] = Array.isArray(parsed.suggestedMedicines)
    ? parsed.suggestedMedicines
        .filter((m) => m && typeof m.name === 'string' && m.name.trim().length > 0)
        .slice(0, 6)
        .map((m) => {
          const validTimes = Array.isArray(m.reminderTimes)
            ? Array.from(new Set(m.reminderTimes.filter((t) => VALID_HHMM.test(String(t))))).sort()
            : [];
          const fallbackTimes =
            m.frequencyPreset === 'twice'
              ? ['08:00', '20:00']
              : m.frequencyPreset === 'thrice'
                ? ['08:00', '14:00', '20:00']
                : m.frequencyPreset === 'four'
                  ? ['08:00', '12:00', '16:00', '20:00']
                  : ['08:00'];
          const matched =
            Boolean(m.referenceMatched) ||
            refNamesLower.has(m.name.toLowerCase()) ||
            refNamesLower.has(String(m.genericName || '').toLowerCase());
          return {
            ...m,
            name: m.name.trim(),
            genericName: (m.genericName || '').trim(),
            strength: (m.strength || '').trim(),
            typicalDose: (m.typicalDose || '1 dose').trim(),
            reminderTimes: validTimes.length > 0 ? validTimes : fallbackTimes,
            consultDoctorNote:
              m.consultDoctorNote?.trim() || 'Consult a qualified doctor first before taking this medicine.',
            referenceMatched: matched,
          };
        })
    : [];

  const defaultMealTimes: Record<MealReminderType, string> = {
    early_water: '06:30',
    breakfast: '08:30',
    mid_morning: '11:00',
    lunch: '13:30',
    evening_snack: '17:00',
    dinner: '20:00',
    bedtime: '21:30',
  };
  const rawNut = parsed.suggestedNutrition;
  const normalizedNutrition: SuggestedNutrition = {
    summary: typeof rawNut?.summary === 'string' ? rawNut.summary : '',
    avoidFoods: Array.isArray(rawNut?.avoidFoods) ? rawNut.avoidFoods : [],
    meals: Array.isArray(rawNut?.meals)
      ? rawNut.meals
          .filter((meal) => meal && meal.mealType && meal.foodName)
          .slice(0, 7)
          .map((meal) => ({
            ...meal,
            suggestedTime: VALID_HHMM.test(String(meal.suggestedTime))
              ? meal.suggestedTime
              : defaultMealTimes[meal.mealType] || '08:30',
          }))
      : [],
  };

  return {
    ...parsed,
    suggestedMedicines: parsed.stage === 'analysis' ? normalizedMeds : [],
    suggestedNutrition:
      parsed.stage === 'analysis'
        ? normalizedNutrition
        : { summary: '', avoidFoods: [], meals: [] },
  };
}

export interface ReportAnalysisOutput {
  reportType: string;
  title: string;
  labName: string;
  reportDate: string;
  extractedFacts: Array<{
    testName: string;
    result: string;
    numericValue: number | null;
    unit: string;
    referenceRange: string;
    status: 'normal' | 'high' | 'low' | 'borderline' | 'unknown';
    explanation: string;
  }>;
  aiExplanation: string;
  comparisonNote: string;
  doctorQuestions: string[];
}

export async function analyzeMedicalReportAI(params: {
  language: Language;
  reportType: string;
  textContent?: string;
  fileBase64?: string;
  mimeType?: string;
  previousReportsSummary: string;
}): Promise<ReportAnalysisOutput> {
  const ai = getAIClient();
  const langText = LANG_LABEL[params.language];

  const blocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string }
  > = [];

  if (params.fileBase64 && params.mimeType) {
    const cleanB64 = params.fileBase64.includes(',')
      ? params.fileBase64.split(',')[1]
      : params.fileBase64;
    if (params.mimeType === 'application/pdf') {
      blocks.push({ type: 'document', mime_type: 'application/pdf', data: cleanB64 });
    } else if (params.mimeType.startsWith('image/')) {
      blocks.push({ type: 'image', mime_type: params.mimeType, data: cleanB64 });
    }
  }

  blocks.push({
    type: 'text',
    text: `Extract and explain this medical report strictly in ${langText}.
Expected report type hint: ${params.reportType || 'General Lab Report'}.
Previous reports context for comparison: ${params.previousReportsSummary || 'No previous reports yet'}.
${params.textContent ? `Additional text pasted/entered by user:\n${params.textContent}` : ''}

RULES:
- Extract every visible test name, result, numeric value (or null if non-numeric), unit, and laboratory reference range.
- Never interpret abnormal values without referencing the printed lab range and patient context.
- Clearly distinguish extracted facts from AI explanations.
- Do not diagnose or prescribe.`,
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: blocks,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reportType: { type: 'string' },
          title: { type: 'string' },
          labName: { type: 'string' },
          reportDate: { type: 'string' },
          extractedFacts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                testName: { type: 'string' },
                result: { type: 'string' },
                numericValue: { type: ['number', 'null'] },
                unit: { type: 'string' },
                referenceRange: { type: 'string' },
                status: { type: 'string', enum: ['normal', 'high', 'low', 'borderline', 'unknown'] },
                explanation: { type: 'string' },
              },
              required: ['testName', 'result', 'numericValue', 'unit', 'referenceRange', 'status', 'explanation'],
            },
          },
          aiExplanation: { type: 'string' },
          comparisonNote: { type: 'string' },
          doctorQuestions: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'reportType',
          'title',
          'labName',
          'reportDate',
          'extractedFacts',
          'aiExplanation',
          'comparisonNote',
          'doctorQuestions',
        ],
      },
    },
  });

  const parsed = safeParseJson<ReportAnalysisOutput | null>(interaction.output_text, null);
  if (!parsed) throw new Error('Could not parse medical report analysis');
  return parsed;
}

export interface FoodAnalysisOutput {
  foodName: string;
  estimatedServing: string;
  ingredients: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  fiberG: number;
  vitamins: string;
  minerals: string;
  healthNote: string;
  needsConfirmation: string;
}

export async function analyzeFoodAI(params: {
  language: Language;
  query?: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<FoodAnalysisOutput> {
  const ai = getAIClient();
  const langText = LANG_LABEL[params.language];
  const blocks: Array<
    { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (params.imageBase64 && params.mimeType && params.mimeType.startsWith('image/')) {
    const cleanB64 = params.imageBase64.includes(',')
      ? params.imageBase64.split(',')[1]
      : params.imageBase64;
    blocks.push({ type: 'image', mime_type: params.mimeType, data: cleanB64 });
  }

  blocks.push({
    type: 'text',
    text: `Estimate food identity and nutrition strictly in ${langText}.
Food query / portion hint: ${params.query || 'Analyze the uploaded meal photo carefully.'}
Clearly note this is an estimate based on visual appearance or typical Indian/Gujarati/international recipes and ask the user to confirm portion size and oil/ghee quantities.`,
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: blocks,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          foodName: { type: 'string' },
          estimatedServing: { type: 'string' },
          ingredients: { type: 'string' },
          calories: { type: 'number' },
          carbsG: { type: 'number' },
          proteinG: { type: 'number' },
          fatG: { type: 'number' },
          fiberG: { type: 'number' },
          vitamins: { type: 'string' },
          minerals: { type: 'string' },
          healthNote: { type: 'string' },
          needsConfirmation: { type: 'string' },
        },
        required: [
          'foodName',
          'estimatedServing',
          'ingredients',
          'calories',
          'carbsG',
          'proteinG',
          'fatG',
          'fiberG',
          'vitamins',
          'minerals',
          'healthNote',
          'needsConfirmation',
        ],
      },
    },
  });

  const parsed = safeParseJson<FoodAnalysisOutput | null>(interaction.output_text, null);
  if (!parsed) throw new Error('Could not parse food analysis');
  return parsed;
}

export async function generateDietPlanAI(params: {
  language: Language;
  age: number;
  sex: string;
  heightCm: number | null;
  weightKg: number | null;
  goal: string;
  condition: string;
  conditions?: string[];
  dietType: string;
  cuisineFocus?: string;
  allergies: string[];
  dislikedFoods?: string[];
  preferredFoods?: string[];
  dailyBudgetInr?: number;
  mealsPerDay?: number;
  activityLevel: string;
  weeksCount?: number;
  kidneyContext?: KidneyContext;
  currentMedications?: string[];
  reportsSummary?: string;
  foodDatabase: FoodItem[];
}) {
  const ai = getAIClient();
  const langText = LANG_LABEL[params.language];
  const weeksCount = Math.max(1, Math.min(4, Math.round(params.weeksCount || 1)));
  const conditionsList = Array.from(
    new Set(
      [
        ...(params.conditions || []),
        ...(params.condition && params.condition.toLowerCase() !== 'none' ? [params.condition] : []),
      ]
        .map((c) => c.trim())
        .filter((c) => c && c.toLowerCase() !== 'none')
    )
  );
  const conditionDisplay = conditionsList.length > 0 ? conditionsList.join(', ') : 'None';
  const bmi =
    params.heightCm && params.weightKg && params.heightCm > 0
      ? Number((params.weightKg / Math.pow(params.heightCm / 100, 2)).toFixed(1))
      : null;

  const isFemale = /female|woman/i.test(params.sex || '');
  const minSafeCalories = isFemale ? 1200 : 1400;

  const candidateFoods = selectRelevantFoodsFromDB({
    foods: params.foodDatabase,
    dietType: params.dietType,
    condition: params.condition,
    conditions: conditionsList,
    goal: params.goal,
    allergies: params.allergies,
    dislikedFoods: params.dislikedFoods,
    preferredFoods: params.preferredFoods,
    maxItems: 115,
  });

  const codeMap = new Map<string, FoodItem>();
  const nameMap = new Map<string, FoodItem>();
  for (const f of params.foodDatabase) {
    if (f.code) codeMap.set(f.code.toUpperCase(), f);
    nameMap.set(f.name.toLowerCase(), f);
  }

  const compactNutritionTable = candidateFoods
    .map((f) => {
      const code = f.code || f.id;
      const ca = f.calciumMg ?? 0;
      const fe = f.ironMg ?? 0;
      const vc = f.vitaminCMg ?? 0;
      return `${code} | ${f.name}${f.regionalNames ? ` (${f.regionalNames.split('/')[0].trim()})` : ''} | ${f.category} | ${f.calories}kcal | P:${f.proteinG}g C:${f.carbsG}g F:${f.fatG}g Fib:${f.fiberG}g | Ca:${ca}mg Fe:${fe}mg VitC:${vc}mg`;
    })
    .join('\n');

  const daySchema = {
    type: 'object',
    properties: {
      day: { type: 'string' },
      breakfast: { type: 'string' },
      morningSnack: { type: 'string' },
      lunch: { type: 'string' },
      snack: { type: 'string' },
      dinner: { type: 'string' },
      mealTimings: {
        type: 'object',
        properties: {
          breakfast: { type: 'string' },
          morningSnack: { type: 'string' },
          lunch: { type: 'string' },
          snack: { type: 'string' },
          dinner: { type: 'string' },
        },
        required: ['breakfast', 'morningSnack', 'lunch', 'snack', 'dinner'],
      },
      totalCalories: { type: 'number' },
      proteinG: { type: 'number' },
      carbsG: { type: 'number' },
      fatG: { type: 'number' },
      fiberG: { type: 'number' },
      keyFoods: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'day',
      'breakfast',
      'morningSnack',
      'lunch',
      'snack',
      'dinner',
      'mealTimings',
      'totalCalories',
      'proteinG',
      'carbsG',
      'fatG',
      'fiberG',
      'keyFoods',
    ],
  };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `You are Svayu's clinical nutrition planner for India (${params.cuisineFocus || 'Gujarati & Indian regional'} focus).
Create a structured ${weeksCount}-WEEK personalized diet plan strictly in ${langText}.

CRITICAL GROUNDING & SAFETY RULES:
1. Recommend foods and build meals DIRECTLY from the backend Indian Nutrition Database (IFCT 2017 & Gopalan 2004, values per 100g edible portion) provided below. Include realistic serving quantities in grams/ml for every meal item!
2. Divide cleanly into EXACTLY ${weeksCount} week(s) (Week 1 to Week ${weeksCount}), each with a distinct progression theme and 7 days per week (Mon–Sun).
3. Include breakfast, morningSnack, lunch, snack (evening snack), and dinner plus realistic HH:MM 24-hour "mealTimings" (e.g., breakfast "08:00", morningSnack "11:00", lunch "13:30", snack "17:00", dinner "20:00").
4. SAFE CALORIE FLOOR: Never recommend unsafe crash diets; keep dailyCalories >= ${minSafeCalories} kcal unless a doctor supervises otherwise.
5. NEVER diagnose diseases and NEVER prescribe medicines or supplements.
6. MULTI-DISEASE SAFETY: Evaluate ALL selected health conditions together (${conditionDisplay}). Address conflicts carefully (e.g., Diabetes + Kidney Disease needs balanced carbs without high potassium/phosphorus/excess protein).
7. ${params.kidneyContext ? `KIDNEY DISEASE CONTEXT: Stage=${params.kidneyContext.stage || 'Unspecified'}, OnDialysis=${params.kidneyContext.onDialysis ? 'Yes' : 'No'}, LabNotes=${params.kidneyContext.labNotes || 'None'}. Explicitly emphasize nephrology/dietitian review before changing potassium, sodium, phosphorus, protein, or fluid intake.` : 'If any chronic disease is listed, clearly remind the patient in both "diseaseGuidance.precautions" and "notes" to confirm with a doctor or registered dietitian.'}
8. MEDICATION-FOOD INTERACTIONS: Check current medications (${params.currentMedications?.join(', ') || 'none listed'}) and summarize real practical precautions (e.g., green leafy veg consistency on warfarin, calcium/iron spacing with levothyroxine, meal timing with diabetes meds, low-sodium/potassium cautions with ACE/ARB).
9. Respect dietary type (${params.dietType}), allergies (${params.allergies.join(', ') || 'none listed'}), disliked foods (${params.dislikedFoods?.join(', ') || 'none listed'}), preferred foods (${params.preferredFoods?.join(', ') || 'none listed'}), daily budget (${params.dailyBudgetInr ? `₹${params.dailyBudgetInr}/day` : 'budget-conscious home cooking'}), and cuisine focus (${params.cuisineFocus || 'Gujarati'}).
10. Provide a practical weekly "shoppingList" with estimated INR costs summing close to "estimatedWeeklyBudgetInr", plus 4-6 practical budget-friendly or allergy-safe "alternatives".
11. In "recommendedFoods", pick 8 to 12 top items from the provided database using their EXACT "code" (or id).

User Profile & Context:
${JSON.stringify({
  age: params.age,
  sex: params.sex,
  heightCm: params.heightCm,
  weightKg: params.weightKg,
  bmi,
  goal: params.goal,
  conditions: conditionsList,
  dietType: params.dietType,
  cuisineFocus: params.cuisineFocus || 'Gujarati',
  allergies: params.allergies,
  dislikedFoods: params.dislikedFoods || [],
  preferredFoods: params.preferredFoods || [],
  dailyBudgetInr: params.dailyBudgetInr || null,
  mealsPerDay: params.mealsPerDay || 5,
  activityLevel: params.activityLevel,
  weeksCount,
  kidneyContext: params.kidneyContext || null,
  currentMedications: params.currentMedications || [],
  recentReportsSummary: params.reportsSummary || '',
})}

BACKEND NUTRITION DATABASE (${candidateFoods.length} pre-filtered items from ${params.foodDatabase.length} stored foods; per 100g or listed serving):
${compactNutritionTable}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          dailyCalories: { type: 'number' },
          proteinTargetG: { type: 'number' },
          carbsTargetG: { type: 'number' },
          fatTargetG: { type: 'number' },
          fiberTargetG: { type: 'number' },
          focusNutrients: { type: 'array', items: { type: 'string' } },
          recommendedFoods: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                name: { type: 'string' },
                category: { type: 'string' },
                reason: { type: 'string' },
                per100g: { type: 'string' },
              },
              required: ['code', 'name', 'category', 'reason', 'per100g'],
            },
          },
          diseaseGuidance: {
            type: 'object',
            properties: {
              preferFoods: { type: 'array', items: { type: 'string' } },
              avoidFoods: { type: 'array', items: { type: 'string' } },
              nutrientTargets: { type: 'string' },
              medicationInteractions: { type: 'string' },
              precautions: { type: 'string' },
            },
            required: ['preferFoods', 'avoidFoods', 'nutrientTargets', 'medicationInteractions', 'precautions'],
          },
          shoppingList: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                item: { type: 'string' },
                quantity: { type: 'string' },
                estimatedCostInr: { type: 'number' },
              },
              required: ['item', 'quantity', 'estimatedCostInr'],
            },
          },
          estimatedWeeklyBudgetInr: { type: 'number' },
          alternatives: { type: 'array', items: { type: 'string' } },
          notes: { type: 'string' },
          weeks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                weekNumber: { type: 'number' },
                theme: { type: 'string' },
                targetFocus: { type: 'string' },
                days: {
                  type: 'array',
                  items: daySchema,
                },
              },
              required: ['weekNumber', 'theme', 'targetFocus', 'days'],
            },
          },
        },
        required: [
          'dailyCalories',
          'proteinTargetG',
          'carbsTargetG',
          'fatTargetG',
          'fiberTargetG',
          'focusNutrients',
          'recommendedFoods',
          'diseaseGuidance',
          'shoppingList',
          'estimatedWeeklyBudgetInr',
          'alternatives',
          'notes',
          'weeks',
        ],
      },
    },
  });

  const parsed = safeParseJson<{
    dailyCalories: number;
    proteinTargetG: number;
    carbsTargetG: number;
    fatTargetG: number;
    fiberTargetG: number;
    focusNutrients: string[];
    recommendedFoods: RecommendedFoodRef[];
    diseaseGuidance?: DiseaseGuidance;
    shoppingList?: ShoppingListItem[];
    estimatedWeeklyBudgetInr?: number;
    alternatives?: string[];
    notes: string;
    weeks: DietPlanWeek[];
  } | null>(interaction.output_text, null);

  if (!parsed || !Array.isArray(parsed.weeks) || parsed.weeks.length === 0) {
    throw new Error('Could not parse weekly diet plan');
  }

  // Enforce safe calorie floor defensively
  const safeDailyCalories = Math.max(minSafeCalories, Math.round(Number(parsed.dailyCalories) || minSafeCalories));

  // Ground/verify nutrient strings for recommendedFoods directly against stored DB
  const verifiedRecommended: RecommendedFoodRef[] = (parsed.recommendedFoods || []).map((rec) => {
    const dbMatch =
      nameMap.get(String(rec.name || '').trim().toLowerCase()) ||
      codeMap.get(String(rec.code || '').trim().toUpperCase());
    if (dbMatch) {
      return {
        code: dbMatch.code || dbMatch.id,
        name: dbMatch.name,
        category: dbMatch.category,
        reason: rec.reason,
        per100g: `${dbMatch.calories} kcal · P ${dbMatch.proteinG}g · C ${dbMatch.carbsG}g · F ${dbMatch.fatG}g · Fib ${dbMatch.fiberG}g · Fe ${dbMatch.ironMg ?? 0}mg · Ca ${dbMatch.calciumMg ?? 0}mg`,
      };
    }
    return rec;
  });

  const normalizedWeeks: DietPlanWeek[] = parsed.weeks.slice(0, weeksCount).map((w, idx) => ({
    weekNumber: idx + 1,
    theme: w.theme || `Week ${idx + 1}`,
    targetFocus: w.targetFocus || '',
    days: Array.isArray(w.days)
      ? w.days.map((d) => ({
          ...d,
          mealTimings: {
            breakfast: VALID_HHMM.test(String(d.mealTimings?.breakfast)) ? d.mealTimings?.breakfast : '08:00',
            morningSnack: VALID_HHMM.test(String(d.mealTimings?.morningSnack)) ? d.mealTimings?.morningSnack : '11:00',
            lunch: VALID_HHMM.test(String(d.mealTimings?.lunch)) ? d.mealTimings?.lunch : '13:30',
            snack: VALID_HHMM.test(String(d.mealTimings?.snack)) ? d.mealTimings?.snack : '17:00',
            dinner: VALID_HHMM.test(String(d.mealTimings?.dinner)) ? d.mealTimings?.dinner : '20:00',
          },
        }))
      : [],
  }));

  const firstWeekDays: DietPlanDay[] = normalizedWeeks[0]?.days || [];

  return {
    sourceType: 'ai' as const,
    weeksCount: normalizedWeeks.length,
    dailyCalories: safeDailyCalories,
    proteinTargetG: Math.round(parsed.proteinTargetG || 0),
    carbsTargetG: Math.round(parsed.carbsTargetG || 0),
    fatTargetG: Math.round(parsed.fatTargetG || 0),
    fiberTargetG: Math.round(parsed.fiberTargetG || 0),
    focusNutrients: parsed.focusNutrients || [],
    recommendedFoods: verifiedRecommended,
    diseaseGuidance: parsed.diseaseGuidance,
    shoppingList: Array.isArray(parsed.shoppingList) ? parsed.shoppingList : [],
    estimatedWeeklyBudgetInr: Math.round(Number(parsed.estimatedWeeklyBudgetInr) || 0),
    alternatives: Array.isArray(parsed.alternatives) ? parsed.alternatives : [],
    notes: parsed.notes,
    weeks: normalizedWeeks,
    days: firstWeekDays,
    groundedFoodCount: params.foodDatabase.length,
  };
}

export async function analyzeVitalsAI(params: {
  language: Language;
  age: number;
  sex: string;
  conditions: string[];
  vitals: VitalRecord[];
}) {
  const ai = getAIClient();
  const langText = LANG_LABEL[params.language];
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Review these recorded personal health vitals strictly in ${langText}.
Profile: age=${params.age}, sex=${params.sex}, conditions=${params.conditions.join(', ') || 'none listed'}.
Vitals (latest first, up to 40): ${JSON.stringify(params.vitals.slice(0, 40))}
RULES:
- Do NOT diagnose disease from vitals alone.
- Use clinically appropriate age/context categories (for BP, glucose fasting/post-meal/random, temperature site, SpO2, BMI).
- Highlight repeated abnormal trends and recommend medical follow-up or urgent 108/112 care if dangerously high/low.
- Clearly note self-reported readings versus doctor-entered readings.`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          overview: { type: 'string' },
          urgentFlag: { type: 'boolean' },
          trends: { type: 'array', items: { type: 'string' } },
          abnormalReadings: { type: 'array', items: { type: 'string' } },
          nextSteps: { type: 'array', items: { type: 'string' } },
        },
        required: ['overview', 'urgentFlag', 'trends', 'abnormalReadings', 'nextSteps'],
      },
    },
  });
  const parsed = safeParseJson<{
    overview: string;
    urgentFlag: boolean;
    trends: string[];
    abnormalReadings: string[];
    nextSteps: string[];
  } | null>(interaction.output_text, null);
  if (!parsed) throw new Error('Could not parse vitals analysis');
  return parsed;
}

export async function generateDoctorSummaryAI(params: {
  language: Language;
  profileSummary: string;
  symptomsSummary: string;
  reportsSummary: string;
  medicinesSummary: string;
  vitalsSummary: string;
}) {
  const ai = getAIClient();
  const langText = LANG_LABEL[params.language];
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Prepare a concise, structured Doctor Visit Summary strictly in ${langText}.
Data:
Profile: ${params.profileSummary}
Symptoms: ${params.symptomsSummary}
Reports: ${params.reportsSummary}
Medicines: ${params.medicinesSummary}
Vitals: ${params.vitalsSummary}

CRITICAL RULES:
- Clearly separate extractedFacts (exact dated facts from patient records) from aiObservations (unconfirmed patterns to discuss with the doctor).
- Never claim a symptom caused a disease merely because both appear in the timeline.`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          extractedFacts: { type: 'array', items: { type: 'string' } },
          aiObservations: { type: 'array', items: { type: 'string' } },
          medicationsList: { type: 'array', items: { type: 'string' } },
          abnormalLabs: { type: 'array', items: { type: 'string' } },
          vitalsSnapshot: { type: 'array', items: { type: 'string' } },
          questionsForDoctor: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'extractedFacts',
          'aiObservations',
          'medicationsList',
          'abnormalLabs',
          'vitalsSnapshot',
          'questionsForDoctor',
        ],
      },
    },
  });
  const parsed = safeParseJson<{
    extractedFacts: string[];
    aiObservations: string[];
    medicationsList: string[];
    abnormalLabs: string[];
    vitalsSnapshot: string[];
    questionsForDoctor: string[];
  } | null>(interaction.output_text, null);
  if (!parsed) throw new Error('Could not parse doctor summary');
  return parsed;
}

export async function extractPrescriptionAI(params: {
  imageBase64: string;
  mimeType: string;
  language: Language;
}) {
  const ai = getAIClient();
  const cleanB64 = params.imageBase64.includes(',')
    ? params.imageBase64.split(',')[1]
    : params.imageBase64;
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      { type: 'image', mime_type: params.mimeType, data: cleanB64 },
      {
        type: 'text',
        text: `Read this prescription image carefully (reply in ${LANG_LABEL[params.language]}). Extract medicine entries for the patient to confirm manually against their original prescription. Do NOT invent missing doses; put "" if unclear.`,
      },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          doctorName: { type: 'string' },
          medicines: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                strength: { type: 'string' },
                prescribedDose: { type: 'string' },
                frequency: { type: 'string' },
                foodTiming: { type: 'string', enum: ['before_food', 'after_food', 'with_food'] },
                instructions: { type: 'string' },
              },
              required: ['name', 'strength', 'prescribedDose', 'frequency', 'foodTiming', 'instructions'],
            },
          },
        },
        required: ['doctorName', 'medicines'],
      },
    },
  });
  const parsed = safeParseJson<{
    doctorName: string;
    medicines: Array<{
      name: string;
      strength: string;
      prescribedDose: string;
      frequency: string;
      foodTiming: 'before_food' | 'after_food' | 'with_food';
      instructions: string;
    }>;
  } | null>(interaction.output_text, null);
  if (!parsed) throw new Error('Could not parse prescription image');
  return parsed;
}

export interface MedicineInfoAIOutput {
  name: string;
  genericName: string;
  system: 'allopathic' | 'generic' | 'ayurvedic' | 'homeopathic';
  evidenceLevel: 'evidence_supported' | 'traditional_limited_evidence';
  drugClass: string;
  indications: string;
  contraindications: string;
  sideEffects: string;
  interactions: string;
  precautions: string;
  conditionNote: string;
  safetyDisclaimer: string;
}

export async function analyzeMedicineInfoAI(params: {
  query?: string;
  imageBase64?: string;
  mimeType?: string;
  language: Language;
  allergies: string[];
  existingConditions: string[];
}): Promise<MedicineInfoAIOutput> {
  const ai = getAIClient();
  const langText = LANG_LABEL[params.language];
  const blocks: Array<
    { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (params.imageBase64 && params.mimeType && params.mimeType.startsWith('image/')) {
    const cleanB64 = params.imageBase64.includes(',')
      ? params.imageBase64.split(',')[1]
      : params.imageBase64;
    blocks.push({ type: 'image', mime_type: params.mimeType, data: cleanB64 });
  }

  blocks.push({
    type: 'text',
    text: `Provide strictly educational medicine reference information in ${langText}.
Query / symptom / medicine name: ${params.query || 'Identify the medicine shown in the uploaded photo and explain it safely.'}
Patient context (for precaution notes only): allergies=${params.allergies.join(', ') || 'none listed'}, conditions=${params.existingConditions.join(', ') || 'none listed'}.

CRITICAL SAFETY RULES:
- Do NOT prescribe medicines, calculate personalized doses, or advise starting/stopping/changing medication.
- Clearly distinguish evidence-supported allopathic/generic information from traditional/limited-evidence Ayurvedic/homeopathic information.
- Highlight potential interactions or allergy cautions relevant to the listed context.
- If the image is unclear, state what is uncertain rather than guessing.`,
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: blocks,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          genericName: { type: 'string' },
          system: { type: 'string', enum: ['allopathic', 'generic', 'ayurvedic', 'homeopathic'] },
          evidenceLevel: { type: 'string', enum: ['evidence_supported', 'traditional_limited_evidence'] },
          drugClass: { type: 'string' },
          indications: { type: 'string' },
          contraindications: { type: 'string' },
          sideEffects: { type: 'string' },
          interactions: { type: 'string' },
          precautions: { type: 'string' },
          conditionNote: { type: 'string' },
          safetyDisclaimer: { type: 'string' },
        },
        required: [
          'name',
          'genericName',
          'system',
          'evidenceLevel',
          'drugClass',
          'indications',
          'contraindications',
          'sideEffects',
          'interactions',
          'precautions',
          'conditionNote',
          'safetyDisclaimer',
        ],
      },
    },
  });

  const parsed = safeParseJson<MedicineInfoAIOutput | null>(interaction.output_text, null);
  if (!parsed) throw new Error('Could not parse medicine information');
  return parsed;
}

const TTS_LOCALE: Record<Language, string> = {
  en: 'en-IN',
  gu: 'gu-IN',
  hi: 'hi-IN',
};

const TTS_STYLE: Record<Language, string> = {
  en: 'Warm, calm, respectful, clear Indian healthcare assistant speaking gently at a steady pace so anyone can understand easily',
  gu: 'Warm, calm, respectful, clear Gujarati healthcare assistant speaking gently and slowly in natural everyday Gujarati',
  hi: 'Warm, calm, respectful, clear Hindi healthcare assistant speaking gently and slowly in natural everyday Hindi',
};

// Module-scope v1beta client dedicated to Gemini 3.8 TTS
let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioKey = '';

function getAudioAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_TTS_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  if (!cachedAudioAi || cachedAudioKey !== apiKey) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedAudioKey = apiKey;
  }
  return cachedAudioAi;
}

function sanitizeForSpeech(raw: string): string {
  return raw
    .replace(/\*\*/g, '')
    .replace(/[*_`#>~]+/g, ' ')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 950);
}

export async function synthesizeSpeechAI(params: {
  text: string;
  language: Language;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const cleanText = sanitizeForSpeech(params.text);
  if (!cleanText) {
    throw new Error('No text provided for speech synthesis.');
  }
  const audioAi = getAudioAIClient();
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: cleanText,
        annotations: [
          {
            type: 'speech_metadata',
            style: TTS_STYLE[params.language] || TTS_STYLE.en,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: TTS_LOCALE[params.language] || 'en-IN',
          voice: 'Kore',
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Speech synthesis did not return audio data.');
  }
  return {
    audioBase64: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
  };
}


