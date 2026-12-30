export type Language = 'en' | 'gu' | 'hi';
export type UserRole = 'user' | 'doctor' | 'super_admin';

export type NavSection =
  | 'home'
  | 'assistant'
  | 'vitals'
  | 'reports'
  | 'library'
  | 'medicines'
  | 'reminders'
  | 'family'
  | 'nutrition'
  | 'hospitals'
  | 'timeline'
  | 'summary'
  | 'profile'
  | 'doctor'
  | 'admin';

/** Loading until the server has said whether this browser is still signed in. */
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface PatientAddress {
  countryCode: string;
  country: string;
  stateCode: string;
  state: string;
  districtCode: string;
  district: string;
  talukaCode: string;
  taluka: string;
  placeCode: string;
  place: string;
  pincode: string;
  pincodeListed: boolean;
  postOffice?: string;
  line: string;
}

export interface DoctorPermissions {
  summaries: boolean;
  reports: boolean;
  vitals: boolean;
  medicines: boolean;
}

export interface PatientProfile {
  id: string;
  fullName: string;
  dateOfBirth?: string;
  /** Worked out by the server. 0 when it is not known. */
  age: number;
  sex: '' | 'male' | 'female' | 'other' | 'prefer_not_to_say';
  photoUploadId?: string;
  alternativePhone?: string;
  address?: PatientAddress;
  previousSurgeries?: string[];
  medicalNotes?: string;
  emergencyContactRelationship?: '' | 'father' | 'mother' | 'brother' | 'sister' | 'spouse' | 'son' | 'daughter' | 'friend' | 'other';
  emergencyContactPhone2?: string;
  shareSummariesConsent?: boolean;
  shareVitalsConsent?: boolean;
  shareMedicinesConsent?: boolean;
  consentChangedAt?: Record<string, string>;
  bloodGroup: string;
  district: string;
  phone: string;
  heightCm: number | null;
  weightKg: number | null;
  allergies: string[];
  existingConditions: string[];
  emergencyContactName: string;
  emergencyContactPhone: string;
  doctorAccessConsent: boolean;
  shareReportsConsent: boolean;
  analyticsConsent: boolean;
  language: Language;
  updatedAt: string;
}

export interface SymptomRecord {
  id: string;
  patientId: string;
  createdAt: string;
  symptoms: string;
  bodyLocation: string;
  duration: string;
  /** Left out when the patient did not say. */
  severity?: 'mild' | 'moderate' | 'severe';
  associatedSymptoms: string;
  followUpAnswers: Array<{ question: string; answer: string }>;
  aiSummary: string;
  possibleConditions: string[];
  recommendedSpecialist: string;
  isEmergency: boolean;
  helpful?: boolean;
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
  possibleConditions: Array<{
    name: string;
    why: string;
    supportingSymptoms: string[];
    urgency: 'routine' | 'soon' | 'urgent';
    /** The health library's page about it, when there is one. */
    libraryId?: string;
  }>;
  missingInformation: string[];
  riskIndicators: string[];
  nextSteps: string[];
  consultation: { when: 'now' | 'today' | 'this_week' | 'routine'; reason: string };
  uncertainty: string;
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
  sources?: KnowledgeSource[];
  /** The saved consultation. Questions asked before an answer are not saved, so they have none. */
  recordId?: string;
}

export interface LabTestRow {
  testName: string;
  result: string;
  numericValue?: number | null;
  unit: string;
  referenceRange: string;
  status: 'normal' | 'high' | 'low' | 'borderline' | 'unknown';
  explanation: string;
}

export interface MedicalReport {
  id: string;
  patientId: string;
  uploadedAt: string;
  reportDate: string;
  reportType: string;
  title: string;
  labName: string;
  fileName: string;
  mimeType: string;
  sourceNote: string;
  extractedFacts: LabTestRow[];
  aiExplanation: string;
  comparisonNote: string;
  doctorQuestions: string[];
  uploadId?: string;
  doctorReviewStatus?: 'not_reviewed' | 'reviewed';
}

export type MedicineFormType =
  | 'tablet'
  | 'capsule'
  | 'syrup'
  | 'drops'
  | 'injection'
  | 'inhaler'
  | 'powder'
  | 'ointment'
  | 'other';

export type FrequencyPreset = 'once' | 'twice' | 'thrice' | 'four' | 'custom';

export interface MedicineItem {
  id: string;
  patientId: string;
  name: string;
  genericName: string;
  medicineType?: MedicineFormType;
  strength: string;
  prescribedDose: string;
  frequency: string;
  frequencyPreset?: FrequencyPreset;
  slots: Array<'morning' | 'afternoon' | 'evening' | 'night'>;
  reminderTimes?: string[];
  foodTiming: 'before_food' | 'after_food' | 'with_food';
  startDate: string;
  endDate: string;
  prescribingDoctor: string;
  instructions: string;
  enabled?: boolean;
  paused?: boolean;
  discontinued?: boolean;
  active: boolean;
  createdAt: string;
}

export interface MedicationLog {
  id: string;
  patientId: string;
  medicineId: string;
  medicineName: string;
  slot: 'morning' | 'afternoon' | 'evening' | 'night';
  reminderTime?: string;
  status: 'taken' | 'missed' | 'skipped_instructed' | 'delayed' | 'pending';
  snoozedUntil?: string;
  snoozeMinutes?: number;
  loggedAt: string;
  date: string;
  note: string;
}

export type MealReminderType =
  | 'early_water'
  | 'breakfast'
  | 'mid_morning'
  | 'lunch'
  | 'evening_snack'
  | 'dinner'
  | 'bedtime';

export interface DietReminderSchedule {
  id: string;
  patientId: string;
  mealType: MealReminderType;
  label: string;
  time: string;
  recommendedFood: string;
  useDietPlanFood: boolean;
  enabled: boolean;
  snoozeMinutes: number;
  updatedAt: string;
}

export interface DietReminderLog {
  id: string;
  patientId: string;
  reminderId: string;
  mealType: MealReminderType;
  label: string;
  reminderTime: string;
  date: string;
  status: 'completed' | 'skipped' | 'snoozed' | 'missed' | 'pending';
  snoozedUntil?: string;
  snoozeMinutes?: number;
  note: string;
  loggedAt: string;
}

export interface WaterReminderConfig {
  patientId: string;
  enabled: boolean;
  intervalMinutes: number;
  startTime: string;
  endTime: string;
  dailyGoalGlasses: number;
  glassMl: number;
  updatedAt: string;
}

export interface WaterReminderLog {
  id: string;
  patientId: string;
  date: string;
  scheduledTime: string;
  status: 'completed' | 'skipped' | 'snoozed' | 'missed';
  snoozedUntil?: string;
  snoozeMinutes?: number;
  loggedAt: string;
}

export type NotificationSound = 'gentle' | 'chime' | 'bell' | 'drop' | 'silent';

export interface NotificationPreferences {
  patientId: string;
  medicineChannelEnabled: boolean;
  dietChannelEnabled: boolean;
  waterChannelEnabled: boolean;
  medicineSound: NotificationSound;
  dietSound: NotificationSound;
  waterSound: NotificationSound;
  vibrationEnabled: boolean;
  voiceEnabled?: boolean;
  missedAlertAfterMinutes: number;
  defaultSnoozeMinutes: 5 | 10 | 15;
  timezone: string;
  language: Language;
  updatedAt: string;
}

export interface MedicineReference {
  id: string;
  name: string;
  genericName: string;
  system: 'allopathic' | 'ayurvedic' | 'homeopathic' | 'generic';
  evidenceLevel: 'evidence_supported' | 'traditional_limited_evidence';
  drugClass: string;
  indications: string;
  contraindications: string;
  sideEffects: string;
  interactions: string;
  precautions: string;
  verified: boolean;
}

export interface FoodItem {
  id: string;
  code?: string;
  name: string;
  regionalNames: string;
  scientificName?: string;
  category: string;
  dietType: 'veg' | 'non_veg';
  servingSize: string;
  basis?: string;
  ingredients: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  fiberG: number;
  calciumMg?: number;
  ironMg?: number;
  vitaminCMg?: number;
  vitamins: string;
  minerals: string;
  suitableFor: string[];
  source: string;
  dataQuality?: string;
}

export interface FoodConsumptionLog {
  id: string;
  patientId: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'water';
  foodName: string;
  serving: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  fiberG: number;
  isPhotoEstimate: boolean;
  confirmedByUser: boolean;
  createdAt: string;
}

export interface DietPlanDay {
  day: string;
  breakfast: string;
  morningSnack?: string;
  lunch: string;
  snack: string;
  dinner: string;
  mealTimings?: {
    breakfast?: string;
    morningSnack?: string;
    lunch?: string;
    snack?: string;
    dinner?: string;
  };
  totalCalories: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
  calciumMg?: number;
  ironMg?: number;
  vitaminCMg?: number;
  keyFoods?: string[];
}

export interface DietPlanWeek {
  weekNumber: number;
  theme: string;
  targetFocus: string;
  days: DietPlanDay[];
}

export interface RecommendedFoodRef {
  code: string;
  name: string;
  category: string;
  reason: string;
  per100g: string;
}

export interface DiseaseGuidance {
  preferFoods: string[];
  avoidFoods: string[];
  nutrientTargets: string;
  medicationInteractions: string;
  precautions: string;
}

export interface ShoppingListItem {
  item: string;
  quantity: string;
  estimatedCostInr?: number;
}

export interface KidneyContext {
  stage: string;
  onDialysis: boolean;
  labNotes: string;
}

export interface CustomRecipeIngredient {
  foodId: string;
  name: string;
  grams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  calciumMg: number;
  ironMg: number;
  vitaminCMg: number;
}

export interface CustomRecipe {
  id: string;
  patientId: string;
  name: string;
  servings: number;
  totalWeightG: number;
  ingredients: CustomRecipeIngredient[];
  createdAt: string;
}

export interface NutritionPreferences {
  patientId: string;
  favouriteFoodIds: string[];
  dislikedFoods: string[];
  preferredFoods: string[];
  dailyBudgetInr: number;
  mealsPerDay: number;
  updatedAt: string;
}

export interface DietPlan {
  id: string;
  patientId: string;
  createdAt: string;
  sourceType?: 'ai' | 'manual';
  title?: string;
  goal: string;
  condition: string;
  conditions?: string[];
  dietType: string;
  cuisineFocus?: string;
  allergies?: string[];
  dislikedFoods?: string[];
  dailyBudgetInr?: number;
  estimatedWeeklyBudgetInr?: number;
  mealsPerDay?: number;
  kidneyContext?: KidneyContext;
  weeksCount?: number;
  dailyCalories: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  fiberTargetG?: number;
  focusNutrients?: string[];
  recommendedFoods?: RecommendedFoodRef[];
  diseaseGuidance?: DiseaseGuidance;
  shoppingList?: ShoppingListItem[];
  alternatives?: string[];
  notes: string;
  days: DietPlanDay[];
  weeks?: DietPlanWeek[];
  groundedFoodCount?: number;
}

export interface HospitalRecord {
  id: string;
  name: string;
  type:
    | 'Government'
    | 'Private'
    | 'Multispecialty'
    | 'Super-specialty'
    | 'Medical College'
    | 'CHC'
    | 'PHC';
  district: string;
  address: string;
  phone: string;
  opdTimings: string;
  emergencyAvailable: boolean;
  departments: string[];
  specialties: string[];
  doctors: string[];
  lat?: number;
  lng?: number;
  verificationStatus: 'verified' | 'pending' | 'unverified';
  verifiedAt?: string;
  sourceRef: string;
}

export type VitalType =
  | 'heart_rate'
  | 'blood_pressure'
  | 'temperature'
  | 'blood_glucose'
  | 'weight'
  | 'height'
  | 'bmi'
  | 'spo2';

export interface VitalRecord {
  id: string;
  patientId: string;
  type: VitalType;
  value: number;
  valueSecondary?: number;
  unit: string;
  measuredAt: string;
  source: 'self_reported' | 'doctor_entered' | 'device';
  enteredBy: string;
  deviceName?: string;
  context?: string;
  notes?: string;
  createdAt: string;
}

export interface TimelineEvent {
  id: string;
  patientId: string;
  date: string;
  category: 'symptom' | 'report' | 'medicine' | 'vital' | 'diet' | 'doctor_visit';
  title: string;
  detail: string;
  source: string;
}

export interface DoctorSummaryRecord {
  id: string;
  patientId: string;
  createdAt: string;
  extractedFacts: string[];
  aiObservations: string[];
  medicationsList: string[];
  abnormalLabs: string[];
  vitalsSnapshot: string[];
  questionsForDoctor: string[];
  approvedByPatient: boolean;
  reviewedAt?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorRole: 'patient' | 'doctor' | 'admin' | 'family_member' | 'caregiver';
  actorName: string;
  action: string;
  target: string;
  detail: string;
}

export interface DashboardPayload {
  profile: PatientProfile;
  symptomHistory: SymptomRecord[];
  medicalReports: MedicalReport[];
  medicines: MedicineItem[];
  medicationLogs: MedicationLog[];
  dietReminders: DietReminderSchedule[];
  dietReminderLogs: DietReminderLog[];
  waterConfig: WaterReminderConfig;
  waterLogs: WaterReminderLog[];
  notificationPrefs: NotificationPreferences;
  foodLogs: FoodConsumptionLog[];
  dietPlans: DietPlan[];
  vitals: VitalRecord[];
  timelineEvents: TimelineEvent[];
  doctorSummaries: DoctorSummaryRecord[];
}

export type FamilyRole = 'owner' | 'family_member' | 'caregiver';
export type FamilyInviteStatus = 'invited' | 'otp_verified' | 'active' | 'declined' | 'revoked';

export interface FamilyConsent {
  shareScheduleWithOwner: boolean;
  shareAdherenceReports: boolean;
  missedDoseAlertsToCaregivers: boolean;
  updatedAt: string;
}

export interface FamilyDevicePublic {
  id: string;
  label: string;
  platform: 'android' | 'ios' | 'web';
  notificationsEnabled: boolean;
  lastSeenAt: string;
  online: boolean;
}

export interface FamilyMemberPublic {
  id: string;
  name: string;
  relationship: string;
  contactType: 'phone' | 'email';
  /** The hidden form of the phone number or email address. */
  phoneMasked: string;
  role: Exclude<FamilyRole, 'owner'>;
  status: FamilyInviteStatus;
  inviteCode: string;
  consent: FamilyConsent;
  language: Language;
  timezone: string;
  createdAt: string;
  acceptedAt?: string;
  revokedAt?: string;
  devices: FamilyDevicePublic[];
  hasConsentToManage: boolean;
}

export interface FamilyMedicinePublic {
  id: string;
  memberId: string;
  name: string;
  strength: string;
  medicineType: MedicineFormType;
  prescribedDose: string;
  frequencyPreset: FrequencyPreset;
  reminderTimes: string[];
  foodTiming: 'before_food' | 'after_food' | 'with_food';
  startDate: string;
  endDate: string;
  prescribingDoctor: string;
  instructions: string;
  enabled: boolean;
  paused: boolean;
  discontinued: boolean;
  updatedAt: string;
}

export type FamilyDoseStatus = 'taken' | 'snoozed' | 'skipped' | 'missed' | 'pending';

export interface FamilyDoseLogPublic {
  id: string;
  memberId: string;
  medicineId: string;
  medicineName: string;
  prescribedDose: string;
  scheduledTime: string;
  date: string;
  status: FamilyDoseStatus;
  snoozeMinutes?: number;
  snoozedUntil?: string;
  note?: string;
  loggedAt: string;
}

export interface FamilyDeliveryPublic {
  id: string;
  memberId: string;
  targetRole: FamilyRole;
  recipientLabel: string;
  medicineName: string;
  prescribedDose: string;
  scheduledTime: string;
  date: string;
  kind: 'dose_reminder' | 'caregiver_missed_alert' | 'invitation';
  channel: 'device_stream' | 'local_notification' | 'sms_webhook' | 'email';
  status: 'queued' | 'delivered' | 'acknowledged' | 'snoozed' | 'skipped' | 'missed' | 'blocked_no_consent';
  createdAt: string;
  deliveredAt?: string;
  acknowledgedAt?: string;
}

export interface FamilySessionInfo {
  role: FamilyRole;
  userId: string;
  name: string;
  memberId?: string;
}

export interface FamilyOverviewPayload {
  session: FamilySessionInfo;
  encryptionEnabled: boolean;
  smsConfigured: boolean;
  emailConfigured: boolean;
  today: string;
  members: FamilyMemberPublic[];
  todaySchedule: Array<{
    key: string;
    /** The member's own date, which can differ from the reader's. */
    date: string;
    memberId: string;
    memberName: string;
    relationship: string;
    medicineId: string;
    medicineName: string;
    strength: string;
    prescribedDose: string;
    medicineType: MedicineFormType;
    foodTiming: 'before_food' | 'after_food' | 'with_food';
    instructions: string;
    scheduledTime: string;
    status: FamilyDoseStatus;
    snoozedUntil?: string;
    loggedAt?: string;
  }>;
  medicines: FamilyMedicinePublic[];
  doseLogs: FamilyDoseLogPublic[];
  deliveries: FamilyDeliveryPublic[];
  alerts: Array<{
    id: string;
    kind: 'dose_reminder' | 'caregiver_missed_alert';
    memberId: string;
    memberName: string;
    medicineId: string;
    medicineName: string;
    prescribedDose: string;
    scheduledTime: string;
    date: string;
    createdAt: string;
  }>;
  summary: {
    taken: number;
    pending: number;
    missed: number;
    skipped: number;
    snoozed: number;
    total: number;
    adherencePercent: number;
  };
}


export interface KnowledgeSource {
  title: string;
  publisher: string;
  url: string;
  publishedOn: string;
  checkedOn: string;
  mayBeOutdated: boolean;
}

export interface LibraryEntry {
  id: string;
  name: string;
  /** `source` is a position in `sources`. */
  sections: Array<{ key: string; items: Array<{ text: string; source: number }> }>;
  review: { reviewer: string; registrationNumber: string; reviewedOn: string } | null;
  genericName?: string;
  brands?: string[];
  sources: KnowledgeSource[];
}

export interface ReadingAlert {
  level: 'emergency' | 'doctor';
  message: Record<Language, string>;
  source: { title: string; publisher: string; url: string };
}
