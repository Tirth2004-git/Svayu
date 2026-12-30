export type Language = 'en' | 'gu' | 'hi';
/** `user` is every normal account. There is one `super_admin`, see services/superAdmin.ts. */
export type UserRole = 'user' | 'doctor' | 'super_admin';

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
  /** Set when the address was found through a post office. */
  postOffice?: string;
  line: string;
}

export interface PatientProfile {
  id: string;
  fullName: string;
  /** YYYY-MM-DD. Without it, `age` is what an older version of the app asked for. */
  dateOfBirth?: string;
  age: number;
  sex: '' | 'male' | 'female' | 'other' | 'prefer_not_to_say';
  bloodGroup: string;
  district: string;
  phone: string;
  alternativePhone?: string;
  address?: PatientAddress;
  heightCm: number | null;
  weightKg: number | null;
  allergies: string[];
  existingConditions: string[];
  emergencyContactName: string;
  emergencyContactRelationship?: '' | 'father' | 'mother' | 'brother' | 'sister' | 'spouse' | 'son' | 'daughter' | 'friend' | 'other';
  emergencyContactPhone: string;
  emergencyContactPhone2?: string;
  previousSurgeries?: string[];
  medicalNotes?: string;
  doctorAccessConsent: boolean;
  shareReportsConsent: boolean;
  // Missing in older profiles; see services/consents.ts
  shareSummariesConsent?: boolean;
  shareVitalsConsent?: boolean;
  shareMedicinesConsent?: boolean;
  /** When each switch was last changed. */
  consentChangedAt?: Record<string, string>;
  analyticsConsent: boolean;
  language: Language;
  photoUploadId?: string;
  updatedAt: string;
}

export interface SymptomRecord {
  id: string;
  patientId: string;
  createdAt: string;
  symptoms: string;
  /** Empty when the patient spoke, since nothing was selected then. */
  bodyLocation: string;
  duration: string;
  severity?: 'mild' | 'moderate' | 'severe';
  associatedSymptoms: string;
  followUpAnswers: Array<{ question: string; answer: string }>;
  aiSummary: string;
  possibleConditions: string[];
  recommendedSpecialist: string;
  isEmergency: boolean;
  /** Whether the patient found the answer helpful. Left out until they say. */
  helpful?: boolean;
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
  uploadId?: string; // The original file, when it was stored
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
  reminderTimes?: string[]; // HH:mm 24h strings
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
  reminderTime?: string; // HH:mm
  status: 'taken' | 'missed' | 'skipped_instructed' | 'delayed' | 'pending';
  snoozedUntil?: string;
  snoozeMinutes?: number;
  loggedAt: string;
  /** When the person answered. Absent when the server filled the entry in by itself. */
  answeredAt?: string;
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
  time: string; // HH:mm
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
  date: string; // YYYY-MM-DD
  status: 'completed' | 'skipped' | 'snoozed' | 'missed' | 'pending';
  snoozedUntil?: string;
  snoozeMinutes?: number;
  note: string;
  loggedAt: string;
  /** When the person answered. Absent when the server filled the entry in by itself. */
  answeredAt?: string;
}

export interface WaterReminderConfig {
  patientId: string;
  enabled: boolean;
  intervalMinutes: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  dailyGoalGlasses: number;
  glassMl: number;
  updatedAt: string;
}

export interface WaterReminderLog {
  id: string;
  patientId: string;
  date: string;
  scheduledTime: string; // HH:mm
  status: 'completed' | 'skipped' | 'snoozed' | 'missed';
  snoozedUntil?: string;
  snoozeMinutes?: number;
  loggedAt: string;
  /** When the person answered. Absent when the server filled the entry in by itself. */
  answeredAt?: string;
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
  ownerId?: string; // Set only on a patient's own recipe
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
  valueSecondary?: number; // diastolic for BP
  unit: string;
  measuredAt: string;
  source: 'self_reported' | 'doctor_entered' | 'device';
  enteredBy: string;
  deviceName?: string;
  context?: string; // e.g., resting, fasting, post_meal, random, oral, axillary, left_arm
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
  reviewedByDoctorId?: string;
  reviewedAt?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorRole: 'patient' | 'doctor' | 'admin' | 'family_member' | 'caregiver';
  actorId?: string;
  outcome?: 'allowed' | 'refused';
  actorName: string;
  action: string;
  target: string;
  detail: string;
}

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  accountStatus?: 'active' | 'disabled';
  /** Raised to end every session of the account. */
  sessionVersion?: number;
  // Doctor accounts only
  doctorStatus?: 'pending' | 'approved' | 'rejected';
  registrationNumber?: string;
  specialization?: string;
  twoFactor?: TwoFactor;
  /** When the person proved, with a code sent there, that the email address is theirs. */
  emailVerifiedAt?: string;
  emailCode?: { hash: string; salt: string; expiresAt: string; attempts: number; sentAt?: string };
  /** When the last password reset email went out. */
  resetSentAt?: string;
}

export interface TwoFactor {
  secret: string;
  recoveryHashes: string[];
  /** Set once the first code was correct. Until then sign-in does not ask for one. */
  enabledAt?: string;
  lastStep?: number;
}

export interface DoctorPermissions {
  summaries: boolean;
  reports: boolean;
  vitals: boolean;
  medicines: boolean;
}

export interface DoctorGrant {
  id: string;
  patientId: string;
  doctorUserId: string;
  createdAt: string;
  permissions?: DoctorPermissions;
}

export type FamilyRole = 'owner' | 'family_member' | 'caregiver';
export type FamilyInviteStatus = 'invited' | 'otp_verified' | 'active' | 'declined' | 'revoked';

export interface FamilyConsent {
  shareScheduleWithOwner: boolean;
  shareAdherenceReports: boolean;
  missedDoseAlertsToCaregivers: boolean;
  updatedAt: string;
}

export interface FamilyMember {
  id: string;
  familyGroupId: string;
  ownerUserId: string;
  linkedUserId?: string;
  name: string;
  relationship: string;
  /** How this person receives codes. Absent means by phone. For 'email', the phone fields hold the email address. */
  contactType?: 'phone' | 'email';
  phoneHash: string;
  phoneMasked: string;
  phoneEncrypted: string;
  role: Exclude<FamilyRole, 'owner'>;
  status: FamilyInviteStatus;
  inviteCode: string;
  consent: FamilyConsent;
  language: Language;
  timezone: string;
  createdAt: string;
  acceptedAt?: string;
  revokedAt?: string;
}

export interface FamilyOtpChallenge {
  id: string;
  memberId: string;
  phoneHash: string;
  codeHash: string;
  codeSalt: string;
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  used: boolean;
  createdAt: string;
}

export interface FamilyDevice {
  id: string;
  memberId: string;
  userId: string;
  label: string;
  platform: 'android' | 'ios' | 'web';
  pushTokenMasked: string;
  notificationsEnabled: boolean;
  lastSeenAt: string;
  createdAt: string;
}

export interface FamilyMedicine {
  id: string;
  familyGroupId: string;
  memberId: string;
  name: string;
  strength: string;
  medicineType: MedicineFormType;
  prescribedDose: string;
  frequencyPreset: FrequencyPreset;
  reminderTimes: string[]; // HH:mm
  foodTiming: 'before_food' | 'after_food' | 'with_food';
  startDate: string;
  endDate: string;
  prescribingDoctor: string;
  instructionsEncrypted: string;
  enabled: boolean;
  paused: boolean;
  discontinued: boolean;
  createdByRole: FamilyRole;
  createdAt: string;
  updatedAt: string;
}

export type FamilyDoseStatus = 'taken' | 'snoozed' | 'skipped' | 'missed' | 'pending';

export interface FamilyDoseLog {
  id: string;
  familyGroupId: string;
  memberId: string;
  medicineId: string;
  medicineName: string;
  prescribedDose: string;
  scheduledTime: string; // HH:mm
  date: string; // YYYY-MM-DD
  status: FamilyDoseStatus;
  snoozeMinutes?: number;
  snoozedUntil?: string;
  acknowledgedByMemberId?: string;
  noteEncrypted?: string;
  loggedAt: string;
  /** When the person answered. Absent when the server filled the entry in by itself. */
  answeredAt?: string;
}

export type FamilyNotificationStatus =
  | 'queued'
  | 'delivered'
  | 'acknowledged'
  | 'snoozed'
  | 'skipped'
  | 'missed'
  | 'blocked_no_consent';

export interface FamilyNotificationDelivery {
  id: string;
  dedupeKey: string;
  familyGroupId: string;
  memberId: string;
  targetRole: FamilyRole;
  recipientLabel: string;
  medicineId: string;
  medicineName: string;
  prescribedDose: string;
  scheduledTime: string;
  date: string;
  kind: 'dose_reminder' | 'caregiver_missed_alert' | 'invitation';
  channel: 'device_stream' | 'local_notification' | 'sms_webhook' | 'email';
  status: FamilyNotificationStatus;
  deviceId?: string;
  createdAt: string;
  deliveredAt?: string;
  acknowledgedAt?: string;
}

/** One browser or installed app that receives medicine reminders while Svayu is closed. */
export interface PushSubscriptionRecord {
  id: string;
  patientId: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: string;
  lastSeenAt: string;
}

/** One reminder for one device. Prevents repeats and authorises the notification's buttons. */
export interface PushDeliveryRecord {
  key: string;
  subscriptionId: string;
  patientId: string;
  medicineId: string;
  slot: MedicationLog['slot'];
  reminderTime: string;
  date: string;
  tokenHash: string;
  usedAction?: string;
  status: 'retry' | 'sent' | 'failed';
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
}

export type UploadKind = 'report' | 'prescription' | 'profile' | 'attachment';

export interface UploadRecord {
  id: string;
  patientId: string;
  kind: UploadKind;
  publicId: string;
  resourceType: 'image' | 'raw';
  format: string;
  mimeType: string;
  bytes: number;
  fileName: string;
  createdAt: string;
}

export interface PrescriptionRecord {
  id: string;
  patientId: string;
  createdAt: string;
  doctorName: string;
  medicines: Array<{
    name: string;
    strength: string;
    prescribedDose: string;
    frequency: string;
    foodTiming: string;
    instructions: string;
  }>;
  uploadId?: string;
  verificationStatus: 'unverified' | 'confirmed_by_patient';
}

/** Every kind of record, by name. The JSON file used exactly this shape; MongoDB has one collection for each. */
export interface StoreData {
  users: UserAccount[];
  doctorGrants?: DoctorGrant[];
  adminCredential: {
    hash: string;
    salt: string;
    claimedAt: string;
  } | null;
  patientProfiles: Record<string, PatientProfile>;
  symptomHistory: SymptomRecord[];
  medicalReports: MedicalReport[];
  medicines: MedicineItem[];
  medicationLogs: MedicationLog[];
  dietReminders: DietReminderSchedule[];
  dietReminderLogs: DietReminderLog[];
  waterConfigs: Record<string, WaterReminderConfig>;
  waterLogs: WaterReminderLog[];
  notificationPrefs: Record<string, NotificationPreferences>;
  familyMembers: FamilyMember[];
  familyOtpChallenges: FamilyOtpChallenge[];
  familyDevices: FamilyDevice[];
  familyMedicines: FamilyMedicine[];
  familyDoseLogs: FamilyDoseLog[];
  familyDeliveries: FamilyNotificationDelivery[];
  foodLogs: FoodConsumptionLog[];
  dietPlans: DietPlan[];
  customRecipes?: CustomRecipe[];
  nutritionPrefs?: Record<string, NutritionPreferences>;
  vitals: VitalRecord[];
  timelineEvents: TimelineEvent[];
  doctorSummaries: DoctorSummaryRecord[];
  hospitals: HospitalRecord[];
  foodDatabase: FoodItem[];
  medicineReference: MedicineReference[];
  auditLogs: AuditLog[];
  pushSubscriptions?: PushSubscriptionRecord[];
  pushDeliveries?: PushDeliveryRecord[];
  uploads?: UploadRecord[];
  prescriptions?: PrescriptionRecord[];
}
