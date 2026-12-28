import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  analyzeFoodAI,
  analyzeMedicalReportAI,
  analyzeMedicineInfoAI,
  analyzeVitalsAI,
  detectEmergencySymptom,
  extractPrescriptionAI,
  generateDietPlanAI,
  generateDoctorSummaryAI,
  runMedicalAssistant,
  synthesizeSpeechAI,
} from './server/ai.ts';
import { getServerSecurityStatus } from './server/config.ts';
import { extractHospitalsFromCSV, SAMPLE_HOSPITAL_CSV } from './server/csv.ts';
import { createFamilyRouter, startFamilyDispatcher } from './server/family.ts';
import { GUJARAT_DISTRICTS } from './server/seedData.ts';
import {
  addAuditLog,
  defaultDietReminders,
  defaultNotificationPrefs,
  defaultProfile,
  defaultWaterConfig,
  hashPassword,
  makeId,
  readStore,
  signToken,
  verifyPassword,
  verifyToken,
  writeStore,
} from './server/store.ts';
import type {
  CustomRecipe,
  CustomRecipeIngredient,
  DietPlan,
  DietPlanDay,
  DietReminderLog,
  DietReminderSchedule,
  FoodItem,
  MedicineItem,
  NotificationPreferences,
  NutritionPreferences,
  UserRole,
  VitalRecord,
  VitalType,
  WaterReminderConfig,
} from './server/types.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const PRIMARY_PATIENT_ID = 'patient-primary';

app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// Helper to resolve bearer session if present
function getSession(req: express.Request) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return verifyToken(token);
}

function getPatientId(req: express.Request): string {
  const session = getSession(req);
  if (session && session.role === 'patient') {
    return session.userId;
  }
  return PRIMARY_PATIENT_ID;
}

function ensureProfile(store: ReturnType<typeof readStore>, patientId: string) {
  if (!store.patientProfiles[patientId]) {
    store.patientProfiles[patientId] = defaultProfile(patientId);
  }
  return store.patientProfiles[patientId];
}

function ensurePatientReminders(store: ReturnType<typeof readStore>, patientId: string) {
  const existingDiet = store.dietReminders.filter((d) => d.patientId === patientId);
  if (existingDiet.length === 0) {
    store.dietReminders.push(...defaultDietReminders(patientId));
  }
  if (!store.waterConfigs[patientId]) {
    store.waterConfigs[patientId] = defaultWaterConfig(patientId);
  }
  if (!store.notificationPrefs[patientId]) {
    const profile = ensureProfile(store, patientId);
    store.notificationPrefs[patientId] = defaultNotificationPrefs(patientId, profile.language || 'en');
  }
  return {
    dietReminders: store.dietReminders.filter((d) => d.patientId === patientId),
    waterConfig: store.waterConfigs[patientId],
    notificationPrefs: store.notificationPrefs[patientId],
  };
}

function slotFromTime(hhmm: string): 'morning' | 'afternoon' | 'evening' | 'night' {
  const hour = Number((hhmm || '08:00').split(':')[0]);
  if (hour >= 4 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

function todayInTimezone(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function handleAiError(res: express.Response, err: unknown) {
  const msg = err instanceof Error ? err.message : 'Unexpected AI service error';
  console.error('[Svayu AI Error]', msg);
  if (msg === 'GEMINI_API_KEY_MISSING') {
    return res.status(503).json({
      error: 'AI service key is not configured yet. Please check Settings > Secrets.',
    });
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(msg)) {
    return res.status(403).json({
      error: 'AI service key could not be validated. Please check Settings > Secrets.',
    });
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return res.status(429).json({
      error: 'AI usage limit reached temporarily. Please wait a moment and try again.',
    });
  }
  return res.status(500).json({ error: msg });
}

// ---------- Health & Bootstrap ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'Svayu' });
});

app.get('/api/meta/districts', (_req, res) => {
  res.json({ districts: GUJARAT_DISTRICTS });
});

app.get('/api/admin/status', (_req, res) => {
  const store = readStore();
  const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  res.json({
    envPasscodeConfigured: envPasscodeSet,
    claimed: envPasscodeSet || Boolean(store.adminCredential),
  });
});

// ---------- Auth Endpoints ----------
const registerSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(180),
  password: z.string().min(6).max(128),
});

app.post('/api/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please provide valid name, email, and password (6+ characters).' });
  const store = readStore();
  const emailLower = parsed.data.email.toLowerCase();
  if (store.users.some((u) => u.email === emailLower)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }
  const { hash, salt } = hashPassword(parsed.data.password);
  const userId = makeId('pat');
  const user = {
    id: userId,
    email: emailLower,
    name: parsed.data.name.trim(),
    role: 'patient' as UserRole,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: new Date().toISOString(),
  };
  store.users.push(user);
  const profile = defaultProfile(userId);
  profile.fullName = user.name;
  store.patientProfiles[userId] = profile;
  addAuditLog(store, 'patient', user.name, 'REGISTER', userId, 'Created patient account');
  writeStore(store);

  const token = signToken({ userId: user.id, role: user.role, name: user.name, email: user.email });
  res.status(201).json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

app.post('/api/auth/login', (req, res) => {
  const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Email and password are required.' });
  const store = readStore();
  const user = store.users.find((u) => u.email === parsed.data.email.toLowerCase());
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash, user.passwordSalt)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const token = signToken({ userId: user.id, role: user.role, name: user.name, email: user.email });
  addAuditLog(store, user.role, user.name, 'LOGIN', user.id, 'User signed in');
  writeStore(store);
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

app.post('/api/admin/claim', (req, res) => {
  const schema = z.object({ passcode: z.string().min(6).max(128) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Passcode must be at least 6 characters.' });
  const store = readStore();
  if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
    return res.status(403).json({ error: 'Admin passcode is already managed via environment secrets.' });
  }
  if (store.adminCredential) {
    return res.status(409).json({ error: 'Admin access has already been claimed. Please sign in.' });
  }
  const { hash, salt } = hashPassword(parsed.data.passcode);
  store.adminCredential = { hash, salt, claimedAt: new Date().toISOString() };
  addAuditLog(store, 'admin', 'Admin', 'ADMIN_CLAIMED', 'system', 'First-run admin credential configured');
  writeStore(store);
  const token = signToken({ userId: 'admin-root', role: 'admin', name: 'Svayu Admin', email: 'admin@svayu.local' });
  res.json({ token, user: { id: 'admin-root', name: 'Svayu Admin', email: 'admin@svayu.local', role: 'admin' } });
});

app.post('/api/admin/login', (req, res) => {
  const schema = z.object({ passcode: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Passcode is required.' });
  const store = readStore();
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  let ok = false;
  if (envPass) {
    ok = parsed.data.passcode === envPass;
  } else if (store.adminCredential) {
    ok = verifyPassword(parsed.data.passcode, store.adminCredential.hash, store.adminCredential.salt);
  }
  if (!ok) return res.status(401).json({ error: 'Incorrect admin passcode.' });
  addAuditLog(store, 'admin', 'Admin', 'ADMIN_LOGIN', 'console', 'Verified admin access');
  writeStore(store);
  const token = signToken({ userId: 'admin-root', role: 'admin', name: 'Svayu Admin', email: 'admin@svayu.local' });
  res.json({ token, user: { id: 'admin-root', name: 'Svayu Admin', email: 'admin@svayu.local', role: 'admin' } });
});

// ---------- Patient Workspace Data ----------
app.get('/api/patient/dashboard', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);
  const rem = ensurePatientReminders(store, patientId);
  res.json({
    profile,
    symptomHistory: store.symptomHistory.filter((s) => s.patientId === patientId),
    medicalReports: store.medicalReports.filter((r) => r.patientId === patientId),
    medicines: store.medicines.filter((m) => m.patientId === patientId),
    medicationLogs: store.medicationLogs.filter((l) => l.patientId === patientId),
    dietReminders: rem.dietReminders,
    dietReminderLogs: store.dietReminderLogs.filter((l) => l.patientId === patientId),
    waterConfig: rem.waterConfig,
    waterLogs: store.waterLogs.filter((l) => l.patientId === patientId),
    notificationPrefs: rem.notificationPrefs,
    foodLogs: store.foodLogs.filter((f) => f.patientId === patientId),
    dietPlans: store.dietPlans.filter((d) => d.patientId === patientId),
    vitals: store.vitals
      .filter((v) => v.patientId === patientId)
      .sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime()),
    timelineEvents: store.timelineEvents
      .filter((t) => t.patientId === patientId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    doctorSummaries: store.doctorSummaries.filter((d) => d.patientId === patientId),
  });
});

app.put('/api/patient/profile', (req, res) => {
  const schema = z.object({
    fullName: z.string().max(120).optional(),
    age: z.number().min(0).max(125).optional(),
    sex: z.enum(['male', 'female', 'other']).optional(),
    bloodGroup: z.string().max(10).optional(),
    district: z.string().max(60).optional(),
    phone: z.string().max(24).optional(),
    heightCm: z.number().min(30).max(250).nullable().optional(),
    weightKg: z.number().min(1).max(350).nullable().optional(),
    allergies: z.array(z.string().max(80)).optional(),
    existingConditions: z.array(z.string().max(100)).optional(),
    emergencyContactName: z.string().max(100).optional(),
    emergencyContactPhone: z.string().max(24).optional(),
    doctorAccessConsent: z.boolean().optional(),
    shareReportsConsent: z.boolean().optional(),
    analyticsConsent: z.boolean().optional(),
    language: z.enum(['en', 'gu', 'hi']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid profile fields.' });
  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);
  Object.assign(profile, parsed.data, { updatedAt: new Date().toISOString() });
  addAuditLog(store, 'patient', profile.fullName || 'Patient', 'PROFILE_UPDATE', patientId, 'Updated profile or consent preferences');
  writeStore(store);
  res.json({ profile });
});

// Delete account / reset patient records (DPDP right to erasure)
app.delete('/api/patient/data', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  store.symptomHistory = store.symptomHistory.filter((x) => x.patientId !== patientId);
  store.medicalReports = store.medicalReports.filter((x) => x.patientId !== patientId);
  store.medicines = store.medicines.filter((x) => x.patientId !== patientId);
  store.medicationLogs = store.medicationLogs.filter((x) => x.patientId !== patientId);
  store.dietReminders = store.dietReminders.filter((x) => x.patientId !== patientId);
  store.dietReminderLogs = store.dietReminderLogs.filter((x) => x.patientId !== patientId);
  store.waterLogs = store.waterLogs.filter((x) => x.patientId !== patientId);
  store.waterConfigs[patientId] = defaultWaterConfig(patientId);
  store.notificationPrefs[patientId] = defaultNotificationPrefs(patientId);
  store.foodLogs = store.foodLogs.filter((x) => x.patientId !== patientId);
  store.dietPlans = store.dietPlans.filter((x) => x.patientId !== patientId);
  store.vitals = store.vitals.filter((x) => x.patientId !== patientId);
  store.timelineEvents = store.timelineEvents.filter((x) => x.patientId !== patientId);
  store.doctorSummaries = store.doctorSummaries.filter((x) => x.patientId !== patientId);
  store.patientProfiles[patientId] = defaultProfile(patientId);
  addAuditLog(store, 'patient', 'Patient', 'DATA_ERASURE', patientId, 'Cleared personal medical records');
  writeStore(store);
  res.json({ ok: true });
});

// ---------- Module 1: AI Medical Assistant ----------
app.post('/api/ai/assistant', async (req, res) => {
  const schema = z.object({
    language: z.enum(['en', 'gu', 'hi']).default('en'),
    message: z.string().min(1).max(2000),
    bodyLocation: z.string().max(100).default('General'),
    duration: z.string().max(100).default(''),
    severity: z.enum(['mild', 'moderate', 'severe']).default('mild'),
    associatedSymptoms: z.string().max(500).default(''),
    history: z
      .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) }))
      .default([]),
    forceAnalysis: z.boolean().optional(),
    imageBase64: z.string().max(10_000_000).optional(),
    mimeType: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please describe your symptom clearly.' });

  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);

  // Step 1: Immediate deterministic emergency check (never delay for AI!)
  const emergency = detectEmergencySymptom(`${parsed.data.message} ${parsed.data.associatedSymptoms}`);
  if (emergency.isEmergency) {
    const emergencyMessages = {
      en: 'URGENT WARNING: Your symptoms may indicate a life-threatening medical emergency. Do NOT wait for online guidance. Call emergency services immediately (112 or 108 Ambulance in Gujarat/India) or go to the nearest hospital emergency department.',
      gu: 'તાત્કાલિક ચેતવણી: તમારા લક્ષણો જીવલેણ કટોકટી સૂચવી શકે છે. ઓનલાઇન જવાબની રાહ ન જુઓ. તરત જ 108 (એમ્બ્યુલન્સ) અથવા 112 પર કૉલ કરો અથવા નજીકની હોસ્પિટલના ઇમરજન્સી વિભાગમાં જાઓ.',
      hi: 'तत्काल चेतावनी: आपके लक्षण किसी गंभीर आपात स्थिति का संकेत हो सकते हैं। ऑनलाइन सलाह की प्रतीक्षा न करें। तुरंत 108 (एम्बुलेंस) या 112 पर कॉल करें या नजदीकी अस्पताल के इमरजेंसी विभाग में जाएं।',
    };
    const record = {
      id: makeId('sym'),
      patientId,
      createdAt: new Date().toISOString(),
      symptoms: parsed.data.message,
      bodyLocation: parsed.data.bodyLocation,
      duration: parsed.data.duration,
      severity: 'severe' as const,
      associatedSymptoms: parsed.data.associatedSymptoms,
      followUpAnswers: [],
      aiSummary: emergencyMessages[parsed.data.language],
      possibleConditions: ['Potential medical emergency'],
      recommendedSpecialist: 'Emergency Department (108 / 112)',
      isEmergency: true,
    };
    store.symptomHistory.unshift(record);
    store.timelineEvents.unshift({
      id: makeId('tl'),
      patientId,
      date: record.createdAt,
      category: 'symptom',
      title: `Emergency alert: ${parsed.data.bodyLocation}`,
      detail: parsed.data.message,
      source: 'AI Medical Assistant',
    });
    writeStore(store);

    return res.json({
      stage: 'emergency',
      reply: emergencyMessages[parsed.data.language],
      followUpQuestions: [],
      possibleConditions: [],
      causesAndRiskFactors: [],
      warningSigns: [parsed.data.message],
      recommendedTests: [],
      imagingNeeds: '',
      recommendedSpecialist: 'Emergency Department',
      clinicalManagement: ['Immediate in-person emergency assessment is required.'],
      suggestedMedicines: [],
      suggestedNutrition: { summary: '', avoidFoods: [], meals: [] },
      homeCare: {
        doList: ['Call 108 or 112 immediately', 'Do not drive yourself if experiencing chest pain or dizziness'],
        avoidList: ['Do not delay care waiting for symptoms to pass'],
        hydrationAndRest: 'Follow emergency dispatcher instructions.',
        whenNotEnough: 'Immediate hospital care is needed right now.',
      },
      treatmentSystems: {
        evidenceSupported: 'Emergency hospital stabilization and physician evaluation.',
        traditionalLimitedEvidence: 'Do NOT use home or traditional remedies in place of emergency care.',
      },
      disclaimer: 'Emergency warning triggered immediately for patient safety.',
    });
  }

  try {
    const activeMeds = store.medicines
      .filter((m) => m.patientId === patientId && m.active)
      .map((m) => `${m.name} ${m.strength}`);

    const aiReply = await runMedicalAssistant({
      ...parsed.data,
      existingConditions: profile.existingConditions,
      currentMedications: activeMeds,
      allergies: profile.allergies,
      medicineReference: store.medicineReference,
      foodDatabase: store.foodDatabase,
    });

    if (aiReply.stage === 'analysis' || aiReply.stage === 'emergency') {
      const record = {
        id: makeId('sym'),
        patientId,
        createdAt: new Date().toISOString(),
        symptoms: parsed.data.message,
        bodyLocation: parsed.data.bodyLocation,
        duration: parsed.data.duration,
        severity: parsed.data.severity,
        associatedSymptoms: parsed.data.associatedSymptoms,
        followUpAnswers: parsed.data.history
          .filter((h) => h.role === 'user')
          .map((h, i) => ({ question: `Turn ${i + 1}`, answer: h.text })),
        aiSummary: aiReply.reply,
        possibleConditions: aiReply.possibleConditions.map((c) => c.name),
        recommendedSpecialist: aiReply.recommendedSpecialist,
        isEmergency: aiReply.stage === 'emergency',
      };
      store.symptomHistory.unshift(record);
      store.timelineEvents.unshift({
        id: makeId('tl'),
        patientId,
        date: record.createdAt,
        category: 'symptom',
        title: `${parsed.data.bodyLocation}: ${parsed.data.message.slice(0, 60)}`,
        detail: `Suggested specialist: ${aiReply.recommendedSpecialist}`,
        source: 'AI Medical Assistant',
      });
      writeStore(store);
    }

    res.json(aiReply);
  } catch (err) {
    handleAiError(res, err);
  }
});

// ---------- Module 1B: Gemini Text-to-Speech (Speaking Mode) ----------
app.post('/api/ai/tts', async (req, res) => {
  const schema = z.object({
    text: z.string().trim().min(1).max(2500),
    language: z.enum(['en', 'gu', 'hi']).default('en'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide valid text to read aloud.' });
  }
  try {
    const audio = await synthesizeSpeechAI(parsed.data);
    res.json(audio);
  } catch (err) {
    handleAiError(res, err);
  }
});

// ---------- Module 2: Medical Reports OCR & Analysis ----------
app.post('/api/ai/report-analyze', async (req, res) => {
  const schema = z.object({
    language: z.enum(['en', 'gu', 'hi']).default('en'),
    reportType: z.string().max(80).default('General Lab Report'),
    fileName: z.string().max(200).default('report-entry'),
    mimeType: z.string().max(100).default('text/plain'),
    fileBase64: z.string().max(10_000_000).optional(),
    textContent: z.string().max(15000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.fileBase64 && !parsed.data.textContent)) {
    return res.status(400).json({ error: 'Please upload a report file (PDF/JPG/PNG) or paste report values.' });
  }

  const store = readStore();
  const patientId = getPatientId(req);
  const previous = store.medicalReports
    .filter((r) => r.patientId === patientId)
    .slice(0, 5)
    .map(
      (r) =>
        `${r.reportDate} ${r.reportType}: ${r.extractedFacts
          .map((f) => `${f.testName}=${f.result} ${f.unit} (${f.status})`)
          .join(', ')}`
    )
    .join('\n');

  try {
    const result = await analyzeMedicalReportAI({
      language: parsed.data.language,
      reportType: parsed.data.reportType,
      textContent: parsed.data.textContent,
      fileBase64: parsed.data.fileBase64,
      mimeType: parsed.data.mimeType,
      previousReportsSummary: previous,
    });

    const report = {
      id: makeId('rep'),
      patientId,
      uploadedAt: new Date().toISOString(),
      reportDate: result.reportDate || new Date().toISOString().slice(0, 10),
      reportType: result.reportType || parsed.data.reportType,
      title: result.title || `${parsed.data.reportType} Report`,
      labName: result.labName || 'Uploaded laboratory report',
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      sourceNote: 'Extracted via AI OCR — please verify values against the original printed report.',
      extractedFacts: result.extractedFacts,
      aiExplanation: result.aiExplanation,
      comparisonNote: result.comparisonNote,
      doctorQuestions: result.doctorQuestions,
    };

    store.medicalReports.unshift(report);
    const abnormalCount = report.extractedFacts.filter(
      (f) => f.status === 'high' || f.status === 'low' || f.status === 'borderline'
    ).length;
    store.timelineEvents.unshift({
      id: makeId('tl'),
      patientId,
      date: report.uploadedAt,
      category: 'report',
      title: `Report uploaded: ${report.title}`,
      detail: `${report.extractedFacts.length} test(s) extracted, ${abnormalCount} flagged for doctor review.`,
      source: report.labName,
    });
    writeStore(store);

    res.status(201).json({ report });
  } catch (err) {
    handleAiError(res, err);
  }
});

// Delete a report
app.delete('/api/reports/:id', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  store.medicalReports = store.medicalReports.filter((r) => !(r.id === req.params.id && r.patientId === patientId));
  writeStore(store);
  res.json({ ok: true });
});

// ---------- Module 3: Medicines & Smart Reminders ----------
app.get('/api/medicines/reference', (req, res) => {
  const store = readStore();
  const q = String(req.query.q || '').toLowerCase().trim();
  const system = String(req.query.system || 'all');
  const items = store.medicineReference.filter((m) => {
    const matchSys = system === 'all' || m.system === system;
    const matchQ =
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.genericName.toLowerCase().includes(q) ||
      m.drugClass.toLowerCase().includes(q);
    return matchSys && matchQ;
  });
  res.json({ medicines: items });
});

app.post('/api/ai/prescription-scan', async (req, res) => {
  const schema = z.object({
    imageBase64: z.string().min(10).max(10_000_000),
    mimeType: z.string().default('image/jpeg'),
    language: z.enum(['en', 'gu', 'hi']).default('en'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please upload a valid prescription image.' });
  try {
    const extracted = await extractPrescriptionAI(parsed.data);
    res.json(extracted);
  } catch (err) {
    handleAiError(res, err);
  }
});

app.post('/api/ai/medicine-info', async (req, res) => {
  const schema = z.object({
    query: z.string().max(400).optional(),
    imageBase64: z.string().max(10_000_000).optional(),
    mimeType: z.string().max(80).optional(),
    language: z.enum(['en', 'gu', 'hi']).default('en'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.query?.trim() && !parsed.data.imageBase64)) {
    return res.status(400).json({ error: 'Please enter a medicine name or upload a photo of the medicine pack.' });
  }
  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);
  try {
    const info = await analyzeMedicineInfoAI({
      ...parsed.data,
      allergies: profile.allergies,
      existingConditions: profile.existingConditions,
    });
    res.json(info);
  } catch (err) {
    handleAiError(res, err);
  }
});

const hhmmRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

app.post('/api/medicines', (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(120),
    genericName: z.string().max(120).default(''),
    medicineType: z
      .enum(['tablet', 'capsule', 'syrup', 'drops', 'injection', 'inhaler', 'powder', 'ointment', 'other'])
      .default('tablet'),
    strength: z.string().max(60).default(''),
    prescribedDose: z.string().min(1).max(80),
    frequency: z.string().max(80).default('Once daily'),
    frequencyPreset: z.enum(['once', 'twice', 'thrice', 'four', 'custom']).default('once'),
    slots: z.array(z.enum(['morning', 'afternoon', 'evening', 'night'])).default([]),
    reminderTimes: z.array(z.string().regex(hhmmRegex)).max(12).default([]),
    foodTiming: z.enum(['before_food', 'after_food', 'with_food']).default('after_food'),
    startDate: z.string().optional(),
    endDate: z.string().default(''),
    prescribingDoctor: z.string().max(120).default(''),
    instructions: z.string().max(300).default(''),
    enabled: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter valid medicine details and reminder times.' });

  const defaultSlotTimes: Record<'morning' | 'afternoon' | 'evening' | 'night', string> = {
    morning: '08:00',
    afternoon: '13:30',
    evening: '18:00',
    night: '21:30',
  };
  const reminderTimes =
    parsed.data.reminderTimes.length > 0
      ? Array.from(new Set(parsed.data.reminderTimes)).sort()
      : parsed.data.slots.length > 0
        ? Array.from(new Set(parsed.data.slots.map((s) => defaultSlotTimes[s]))).sort()
        : ['08:00'];
  const slots =
    parsed.data.slots.length > 0
      ? parsed.data.slots
      : Array.from(new Set(reminderTimes.map(slotFromTime)));

  const store = readStore();
  const patientId = getPatientId(req);
  const rem = ensurePatientReminders(store, patientId);
  const startDate =
    parsed.data.startDate && /^\d{4}-\d{2}-\d{2}$/.test(parsed.data.startDate)
      ? parsed.data.startDate
      : todayInTimezone(rem.notificationPrefs.timezone || 'Asia/Kolkata');

  const item: MedicineItem = {
    id: makeId('med'),
    patientId,
    ...parsed.data,
    startDate,
    slots,
    reminderTimes,
    paused: false,
    discontinued: false,
    active: true,
    createdAt: new Date().toISOString(),
  };
  store.medicines.unshift(item);
  store.timelineEvents.unshift({
    id: makeId('tl'),
    patientId,
    date: item.createdAt,
    category: 'medicine',
    title: `Medicine added: ${item.name} ${item.strength}`.trim(),
    detail: `${item.prescribedDose} · ${item.frequency} (${reminderTimes.join(', ')})`,
    source: item.prescribingDoctor || 'Patient prescription entry',
  });
  writeStore(store);
  res.status(201).json({ medicine: item });
});

app.put('/api/medicines/:id', (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(120).optional(),
    genericName: z.string().max(120).optional(),
    medicineType: z
      .enum(['tablet', 'capsule', 'syrup', 'drops', 'injection', 'inhaler', 'powder', 'ointment', 'other'])
      .optional(),
    strength: z.string().max(60).optional(),
    prescribedDose: z.string().min(1).max(80).optional(),
    frequency: z.string().max(80).optional(),
    frequencyPreset: z.enum(['once', 'twice', 'thrice', 'four', 'custom']).optional(),
    slots: z.array(z.enum(['morning', 'afternoon', 'evening', 'night'])).optional(),
    reminderTimes: z.array(z.string().regex(hhmmRegex)).max(12).optional(),
    foodTiming: z.enum(['before_food', 'after_food', 'with_food']).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    prescribingDoctor: z.string().max(120).optional(),
    instructions: z.string().max(300).optional(),
    enabled: z.boolean().optional(),
    paused: z.boolean().optional(),
    discontinued: z.boolean().optional(),
    active: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid medicine update fields.' });
  const store = readStore();
  const patientId = getPatientId(req);
  const med = store.medicines.find((m) => m.id === req.params.id && m.patientId === patientId);
  if (!med) return res.status(404).json({ error: 'Medicine not found.' });

  Object.assign(med, parsed.data);
  if (parsed.data.reminderTimes && parsed.data.reminderTimes.length > 0) {
    med.reminderTimes = Array.from(new Set(parsed.data.reminderTimes)).sort();
    med.slots = Array.from(new Set(med.reminderTimes.map(slotFromTime)));
  }
  if (parsed.data.discontinued === true) {
    med.active = false;
    med.enabled = false;
    med.paused = false;
  } else if (parsed.data.discontinued === false && parsed.data.paused !== true) {
    med.active = true;
  }
  if (parsed.data.paused === true) {
    med.enabled = false;
  } else if (parsed.data.paused === false && !med.discontinued) {
    med.enabled = true;
    med.active = true;
  }

  writeStore(store);
  res.json({ medicine: med });
});

app.patch('/api/medicines/:id', (req, res) => {
  const schema = z.object({
    active: z.boolean().optional(),
    enabled: z.boolean().optional(),
    paused: z.boolean().optional(),
    discontinued: z.boolean().optional(),
    endDate: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid update.' });
  const store = readStore();
  const patientId = getPatientId(req);
  const med = store.medicines.find((m) => m.id === req.params.id && m.patientId === patientId);
  if (!med) return res.status(404).json({ error: 'Medicine not found.' });
  Object.assign(med, parsed.data);
  if (parsed.data.discontinued === true) {
    med.active = false;
    med.enabled = false;
    med.paused = false;
  }
  writeStore(store);
  res.json({ medicine: med });
});

app.delete('/api/medicines/:id', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const exists = store.medicines.some((m) => m.id === req.params.id && m.patientId === patientId);
  if (!exists) return res.status(404).json({ error: 'Medicine not found.' });
  store.medicines = store.medicines.filter((m) => !(m.id === req.params.id && m.patientId === patientId));
  writeStore(store);
  res.json({ ok: true });
});

app.post('/api/medicines/log', (req, res) => {
  const schema = z.object({
    medicineId: z.string(),
    slot: z.enum(['morning', 'afternoon', 'evening', 'night']).optional(),
    reminderTime: z.string().regex(hhmmRegex).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    status: z.enum(['taken', 'missed', 'skipped_instructed', 'delayed', 'pending']),
    snoozeMinutes: z.number().int().min(1).max(120).optional(),
    snoozedUntil: z.string().optional(),
    note: z.string().max(200).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid medication log.' });
  const store = readStore();
  const patientId = getPatientId(req);
  const med = store.medicines.find((m) => m.id === parsed.data.medicineId && m.patientId === patientId);
  if (!med) return res.status(404).json({ error: 'Medicine not found.' });

  const rem = ensurePatientReminders(store, patientId);
  const dateStr = parsed.data.date || todayInTimezone(rem.notificationPrefs.timezone);
  const slot = parsed.data.slot || (parsed.data.reminderTime ? slotFromTime(parsed.data.reminderTime) : 'morning');
  const remTime = parsed.data.reminderTime || '';

  // Deduplicate/upsert log per medicine + date + (reminderTime or slot)
  const existingIdx = store.medicationLogs.findIndex(
    (l) =>
      l.patientId === patientId &&
      l.medicineId === med.id &&
      l.date === dateStr &&
      (remTime ? l.reminderTime === remTime : !l.reminderTime && l.slot === slot)
  );

  const snoozedUntil =
    parsed.data.status === 'delayed' && parsed.data.snoozeMinutes
      ? new Date(Date.now() + parsed.data.snoozeMinutes * 60_000).toISOString()
      : parsed.data.snoozedUntil;

  const logEntry = {
    id: existingIdx >= 0 ? store.medicationLogs[existingIdx].id : makeId('mlog'),
    patientId,
    medicineId: med.id,
    medicineName: med.name,
    slot,
    reminderTime: remTime || undefined,
    status: parsed.data.status,
    snoozedUntil,
    snoozeMinutes: parsed.data.snoozeMinutes,
    loggedAt: new Date().toISOString(),
    date: dateStr,
    note: parsed.data.note,
  };

  if (existingIdx >= 0) {
    store.medicationLogs[existingIdx] = logEntry;
  } else {
    store.medicationLogs.unshift(logEntry);
  }
  writeStore(store);
  res.status(201).json({ log: logEntry });
});

// ---------- Smart Reminders: Diet, Water, Notification Preferences & Reports ----------
app.put('/api/reminders/diet/:id', (req, res) => {
  const schema = z.object({
    label: z.string().min(1).max(80).optional(),
    time: z.string().regex(hhmmRegex).optional(),
    recommendedFood: z.string().max(300).optional(),
    useDietPlanFood: z.boolean().optional(),
    enabled: z.boolean().optional(),
    snoozeMinutes: z.number().int().min(5).max(30).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid diet reminder update.' });
  const store = readStore();
  const patientId = getPatientId(req);
  ensurePatientReminders(store, patientId);
  const item = store.dietReminders.find((d) => d.id === req.params.id && d.patientId === patientId);
  if (!item) return res.status(404).json({ error: 'Diet reminder not found.' });
  Object.assign(item, parsed.data, { updatedAt: new Date().toISOString() });
  writeStore(store);
  res.json({ reminder: item });
});

app.post('/api/reminders/diet/sync-plan', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const rem = ensurePatientReminders(store, patientId);
  const latestPlan = store.dietPlans.find((d) => d.patientId === patientId);
  if (!latestPlan) {
    return res.status(404).json({ error: 'No AI diet plan found yet. Generate a Weekly Diet Plan under Food & Diet first.' });
  }
  const day = latestPlan.weeks?.[0]?.days?.[0] || latestPlan.days?.[0];
  if (!day) {
    return res.status(400).json({ error: 'Latest diet plan has no daily meals to sync.' });
  }

  let updatedCount = 0;
  const now = new Date().toISOString();
  for (const r of store.dietReminders) {
    if (r.patientId !== patientId) continue;
    if (r.mealType === 'breakfast' && day.breakfast) {
      r.recommendedFood = day.breakfast;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    } else if (r.mealType === 'lunch' && day.lunch) {
      r.recommendedFood = day.lunch;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    } else if ((r.mealType === 'evening_snack' || r.mealType === 'mid_morning') && day.snack) {
      r.recommendedFood = day.snack;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    } else if (r.mealType === 'dinner' && day.dinner) {
      r.recommendedFood = day.dinner;
      r.useDietPlanFood = true;
      r.updatedAt = now;
      updatedCount += 1;
    }
  }
  writeStore(store);
  res.json({
    updatedCount,
    dietReminders: store.dietReminders.filter((d) => d.patientId === patientId),
    planLabel: `${latestPlan.goal} · ${latestPlan.condition} (${day.day})`,
  });
});

app.post('/api/reminders/diet/apply-suggestions', (req, res) => {
  const schema = z.object({
    meals: z
      .array(
        z.object({
          mealType: z.enum([
            'early_water',
            'breakfast',
            'mid_morning',
            'lunch',
            'evening_snack',
            'dinner',
            'bedtime',
          ]),
          suggestedTime: z.string().regex(hhmmRegex).optional(),
          foodName: z.string().min(1).max(300),
          enabled: z.boolean().optional(),
        })
      )
      .min(1)
      .max(14),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide valid meal suggestions to add to your timetable.' });
  }
  const store = readStore();
  const patientId = getPatientId(req);
  ensurePatientReminders(store, patientId);

  const nowIso = new Date().toISOString();
  let updatedCount = 0;
  for (const meal of parsed.data.meals) {
    const target = store.dietReminders.find(
      (d) => d.patientId === patientId && d.mealType === meal.mealType
    );
    if (target) {
      target.recommendedFood = meal.foodName.trim();
      if (meal.suggestedTime) target.time = meal.suggestedTime;
      target.enabled = meal.enabled ?? true;
      target.useDietPlanFood = true;
      target.updatedAt = nowIso;
      updatedCount += 1;
    }
  }
  writeStore(store);
  res.json({
    updatedCount,
    dietReminders: store.dietReminders.filter((d) => d.patientId === patientId),
  });
});

app.post('/api/reminders/diet/log', (req, res) => {
  const schema = z.object({
    reminderId: z.string(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    status: z.enum(['completed', 'skipped', 'snoozed', 'missed', 'pending']),
    snoozeMinutes: z.number().int().min(1).max(120).optional(),
    snoozedUntil: z.string().optional(),
    note: z.string().max(200).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid diet reminder log.' });
  const store = readStore();
  const patientId = getPatientId(req);
  const rem = ensurePatientReminders(store, patientId);
  const schedule = store.dietReminders.find((d) => d.id === parsed.data.reminderId && d.patientId === patientId);
  if (!schedule) return res.status(404).json({ error: 'Diet reminder schedule not found.' });

  const dateStr = parsed.data.date || todayInTimezone(rem.notificationPrefs.timezone);
  const existingIdx = store.dietReminderLogs.findIndex(
    (l) => l.patientId === patientId && l.reminderId === schedule.id && l.date === dateStr
  );

  const snoozedUntil =
    parsed.data.status === 'snoozed' && parsed.data.snoozeMinutes
      ? new Date(Date.now() + parsed.data.snoozeMinutes * 60_000).toISOString()
      : parsed.data.snoozedUntil;

  const entry: DietReminderLog = {
    id: existingIdx >= 0 ? store.dietReminderLogs[existingIdx].id : makeId('dlog'),
    patientId,
    reminderId: schedule.id,
    mealType: schedule.mealType,
    label: schedule.label,
    reminderTime: schedule.time,
    date: dateStr,
    status: parsed.data.status,
    snoozedUntil,
    snoozeMinutes: parsed.data.snoozeMinutes,
    note: parsed.data.note,
    loggedAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    store.dietReminderLogs[existingIdx] = entry;
  } else {
    store.dietReminderLogs.unshift(entry);
  }

  // If early morning water completed, mirror into foodLogs water tracker once
  if (parsed.data.status === 'completed' && schedule.mealType === 'early_water' && existingIdx < 0) {
    store.foodLogs.unshift({
      id: makeId('flog'),
      patientId,
      date: dateStr,
      mealType: 'water',
      foodName: 'Early Morning Water (250 ml)',
      serving: '1 glass',
      calories: 0,
      carbsG: 0,
      proteinG: 0,
      fatG: 0,
      fiberG: 0,
      isPhotoEstimate: false,
      confirmedByUser: true,
      createdAt: new Date().toISOString(),
    });
  }

  writeStore(store);
  res.status(201).json({ log: entry });
});

app.put('/api/reminders/water-config', (req, res) => {
  const schema = z.object({
    enabled: z.boolean().optional(),
    intervalMinutes: z.number().int().min(15).max(360).optional(),
    startTime: z.string().regex(hhmmRegex).optional(),
    endTime: z.string().regex(hhmmRegex).optional(),
    dailyGoalGlasses: z.number().int().min(1).max(24).optional(),
    glassMl: z.number().int().min(100).max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid water reminder settings.' });
  const store = readStore();
  const patientId = getPatientId(req);
  ensurePatientReminders(store, patientId);
  const cfg: WaterReminderConfig = {
    ...store.waterConfigs[patientId],
    ...parsed.data,
    updatedAt: new Date().toISOString(),
  };
  store.waterConfigs[patientId] = cfg;
  writeStore(store);
  res.json({ waterConfig: cfg });
});

app.post('/api/reminders/water/log', (req, res) => {
  const schema = z.object({
    scheduledTime: z.string().regex(hhmmRegex),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    status: z.enum(['completed', 'skipped', 'snoozed', 'missed']),
    snoozeMinutes: z.number().int().min(1).max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid water log.' });
  const store = readStore();
  const patientId = getPatientId(req);
  const rem = ensurePatientReminders(store, patientId);
  const dateStr = parsed.data.date || todayInTimezone(rem.notificationPrefs.timezone);

  const existingIdx = store.waterLogs.findIndex(
    (l) => l.patientId === patientId && l.date === dateStr && l.scheduledTime === parsed.data.scheduledTime
  );
  const wasAlreadyCompleted = existingIdx >= 0 && store.waterLogs[existingIdx].status === 'completed';

  const entry = {
    id: existingIdx >= 0 ? store.waterLogs[existingIdx].id : makeId('wlog'),
    patientId,
    date: dateStr,
    scheduledTime: parsed.data.scheduledTime,
    status: parsed.data.status,
    snoozedUntil:
      parsed.data.status === 'snoozed' && parsed.data.snoozeMinutes
        ? new Date(Date.now() + parsed.data.snoozeMinutes * 60_000).toISOString()
        : undefined,
    snoozeMinutes: parsed.data.snoozeMinutes,
    loggedAt: new Date().toISOString(),
  };
  if (existingIdx >= 0) {
    store.waterLogs[existingIdx] = entry;
  } else {
    store.waterLogs.unshift(entry);
  }

  if (parsed.data.status === 'completed' && !wasAlreadyCompleted) {
    store.foodLogs.unshift({
      id: makeId('flog'),
      patientId,
      date: dateStr,
      mealType: 'water',
      foodName: `Water (${rem.waterConfig.glassMl} ml)`,
      serving: '1 glass',
      calories: 0,
      carbsG: 0,
      proteinG: 0,
      fatG: 0,
      fiberG: 0,
      isPhotoEstimate: false,
      confirmedByUser: true,
      createdAt: new Date().toISOString(),
    });
  }

  writeStore(store);
  res.status(201).json({ log: entry });
});

app.put('/api/reminders/prefs', (req, res) => {
  const schema = z.object({
    medicineChannelEnabled: z.boolean().optional(),
    dietChannelEnabled: z.boolean().optional(),
    waterChannelEnabled: z.boolean().optional(),
    medicineSound: z.enum(['gentle', 'chime', 'bell', 'drop', 'silent']).optional(),
    dietSound: z.enum(['gentle', 'chime', 'bell', 'drop', 'silent']).optional(),
    waterSound: z.enum(['gentle', 'chime', 'bell', 'drop', 'silent']).optional(),
    vibrationEnabled: z.boolean().optional(),
    voiceEnabled: z.boolean().optional(),
    missedAlertAfterMinutes: z.number().int().min(5).max(180).optional(),
    defaultSnoozeMinutes: z.union([z.literal(5), z.literal(10), z.literal(15)]).optional(),
    timezone: z.string().min(2).max(60).optional(),
    language: z.enum(['en', 'gu', 'hi']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid notification preferences.' });
  const store = readStore();
  const patientId = getPatientId(req);
  ensurePatientReminders(store, patientId);
  const next: NotificationPreferences = {
    ...store.notificationPrefs[patientId],
    ...parsed.data,
    updatedAt: new Date().toISOString(),
  };
  store.notificationPrefs[patientId] = next;
  writeStore(store);
  res.json({ notificationPrefs: next });
});

app.get('/api/reminders/security-status', (_req, res) => {
  res.json(getServerSecurityStatus());
});

app.get('/api/reminders/reports', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const rem = ensurePatientReminders(store, patientId);
  const daysParam = req.query.range === 'monthly' ? 30 : 7;
  const tz = rem.notificationPrefs.timezone || 'Asia/Kolkata';

  const dateList: string[] = [];
  const now = new Date();
  for (let i = daysParam - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 86_400_000);
    try {
      dateList.push(
        new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
      );
    } catch {
      dateList.push(d.toISOString().slice(0, 10));
    }
  }

  const enabledMealsCount = rem.dietReminders.filter((d) => d.enabled).length || 1;
  const activeMeds = store.medicines.filter((m) => m.patientId === patientId && !m.discontinued);

  const daily = dateList.map((dateStr) => {
    const medLogs = store.medicationLogs.filter((l) => l.patientId === patientId && l.date === dateStr);
    const dietLogs = store.dietReminderLogs.filter((l) => l.patientId === patientId && l.date === dateStr);
    const waterLogs = store.waterLogs.filter((l) => l.patientId === patientId && l.date === dateStr);

    const medExpected = activeMeds.reduce((sum, m) => {
      if (m.paused) return sum;
      if (m.startDate && dateStr < m.startDate) return sum;
      if (m.endDate && dateStr > m.endDate) return sum;
      return sum + ((m.reminderTimes && m.reminderTimes.length) || m.slots.length || 0);
    }, 0);

    const medTaken = medLogs.filter((l) => l.status === 'taken').length;
    const medMissed = medLogs.filter((l) => l.status === 'missed').length;
    const dietCompleted = dietLogs.filter((l) => l.status === 'completed').length;
    const dietSkipped = dietLogs.filter((l) => l.status === 'skipped' || l.status === 'missed').length;
    const waterCompleted = waterLogs.filter((l) => l.status === 'completed').length;

    return {
      date: dateStr,
      label: dateStr.slice(5), // MM-DD
      medExpected,
      medTaken,
      medMissed,
      medAdherence: medExpected > 0 ? Math.min(100, Math.round((medTaken / medExpected) * 100)) : null,
      dietExpected: enabledMealsCount,
      dietCompleted,
      dietSkipped,
      dietAdherence: Math.min(100, Math.round((dietCompleted / enabledMealsCount) * 100)),
      waterCompleted,
      waterGoal: rem.waterConfig.dailyGoalGlasses,
    };
  });

  res.json({
    range: daysParam === 30 ? 'monthly' : 'weekly',
    daily,
    summary: {
      totalMedTaken: daily.reduce((s, d) => s + d.medTaken, 0),
      totalMedExpected: daily.reduce((s, d) => s + d.medExpected, 0),
      totalDietCompleted: daily.reduce((s, d) => s + d.dietCompleted, 0),
      totalDietExpected: daily.reduce((s, d) => s + d.dietExpected, 0),
      totalWaterGlasses: daily.reduce((s, d) => s + d.waterCompleted, 0),
    },
  });
});

// ---------- Module 4: Nutrition & Diet ----------
const DAIRY_NAME_RE = /\b(milk|curd|dahi|paneer|ghee|butter|cheese|buttermilk|chaas|lassi|khoya|whey|cream|yogurt)\b/i;
const ROOT_VEG_RE =
  /\b(onion|garlic|potato|carrot|beetroot|radish|turnip|ginger|yam|colocasia|sweet potato|tapioca|shallot|asafoetida)\b/i;

function defaultNutritionPrefs(patientId: string): NutritionPreferences {
  return {
    patientId,
    favouriteFoodIds: [],
    dislikedFoods: [],
    preferredFoods: [],
    dailyBudgetInr: 250,
    mealsPerDay: 5,
    updatedAt: new Date().toISOString(),
  };
}

function ensureNutritionPrefs(store: ReturnType<typeof readStore>, patientId: string): NutritionPreferences {
  if (!store.nutritionPrefs) store.nutritionPrefs = {};
  if (!store.nutritionPrefs[patientId]) {
    store.nutritionPrefs[patientId] = defaultNutritionPrefs(patientId);
  }
  return store.nutritionPrefs[patientId];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

app.get('/api/nutrition/foods', (req, res) => {
  const store = readStore();
  const q = String(req.query.q || '').toLowerCase().trim();
  const category = String(req.query.category || 'all');
  const dietType = String(req.query.dietType || 'all').toLowerCase();
  const sort = String(req.query.sort || 'name');
  const favOnly = String(req.query.favOnly || 'false') === 'true';
  const patientId = getPatientId(req);
  const favIds = new Set(store.nutritionPrefs?.[patientId]?.favouriteFoodIds || []);
  const limit = Math.max(1, Math.min(700, Number(req.query.limit) || 60));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const categories = Array.from(new Set(store.foodDatabase.map((f) => f.category))).sort((a, b) =>
    a.localeCompare(b)
  );

  const filtered = store.foodDatabase.filter((f) => {
    const matchCat = category === 'all' || f.category === category;
    const isEgg = f.category === 'Egg and Egg Products' || /\begg\b/i.test(f.name);
    const isDairy = f.category === 'Milk and Milk Products' || (f.dietType === 'veg' && DAIRY_NAME_RE.test(f.name));
    let matchType = true;
    if (dietType === 'veg') matchType = f.dietType === 'veg' && !isEgg;
    else if (dietType === 'non_veg') matchType = f.dietType === 'non_veg';
    else if (dietType === 'vegan') matchType = f.dietType === 'veg' && !isEgg && !isDairy && !/\bhoney\b/i.test(f.name);
    else if (dietType === 'jain') matchType = f.dietType === 'veg' && !isEgg && f.category !== 'Roots and Tubers' && !ROOT_VEG_RE.test(f.name);
    else if (dietType === 'eggetarian') matchType = f.dietType === 'veg' || isEgg;
    const matchFav = !favOnly || favIds.has(f.id);
    const matchQ =
      !q ||
      f.name.toLowerCase().includes(q) ||
      f.regionalNames.toLowerCase().includes(q) ||
      (f.code && f.code.toLowerCase().includes(q)) ||
      (f.scientificName && f.scientificName.toLowerCase().includes(q)) ||
      f.category.toLowerCase().includes(q) ||
      f.suitableFor.some((s) => s.toLowerCase().includes(q));
    return matchCat && matchType && matchFav && matchQ;
  });

  filtered.sort((a, b) => {
    switch (sort) {
      case 'protein':
        return b.proteinG - a.proteinG;
      case 'iron':
        return (b.ironMg || 0) - (a.ironMg || 0);
      case 'calcium':
        return (b.calciumMg || 0) - (a.calciumMg || 0);
      case 'vitaminC':
        return (b.vitaminCMg || 0) - (a.vitaminCMg || 0);
      case 'fiber':
        return b.fiberG - a.fiberG;
      case 'calories_asc':
        return a.calories - b.calories;
      default:
        return a.name.localeCompare(b.name);
    }
  });

  res.json({
    foods: filtered.slice(offset, offset + limit),
    totalCount: store.foodDatabase.length,
    filteredCount: filtered.length,
    categories,
  });
});

app.get('/api/nutrition/stats', (_req, res) => {
  const store = readStore();
  const sources: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  for (const f of store.foodDatabase) {
    sources[f.source] = (sources[f.source] || 0) + 1;
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
  }
  res.json({
    totalFoods: store.foodDatabase.length,
    categoriesCount: Object.keys(byCategory).length,
    sources,
    byCategory,
  });
});

app.get('/api/nutrition/preferences', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const prefs = ensureNutritionPrefs(store, patientId);
  res.json({ preferences: prefs });
});

app.put('/api/nutrition/preferences', (req, res) => {
  const schema = z.object({
    favouriteFoodIds: z.array(z.string().max(120)).max(300).optional(),
    dislikedFoods: z.array(z.string().max(80)).max(100).optional(),
    preferredFoods: z.array(z.string().max(80)).max(100).optional(),
    dailyBudgetInr: z.number().min(20).max(10000).optional(),
    mealsPerDay: z.number().int().min(2).max(7).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid nutrition preferences.' });
  const store = readStore();
  const patientId = getPatientId(req);
  const current = ensureNutritionPrefs(store, patientId);
  const updated: NutritionPreferences = {
    ...current,
    ...(parsed.data.favouriteFoodIds !== undefined
      ? { favouriteFoodIds: Array.from(new Set(parsed.data.favouriteFoodIds)) }
      : {}),
    ...(parsed.data.dislikedFoods !== undefined
      ? { dislikedFoods: parsed.data.dislikedFoods.map((s) => s.trim()).filter(Boolean) }
      : {}),
    ...(parsed.data.preferredFoods !== undefined
      ? { preferredFoods: parsed.data.preferredFoods.map((s) => s.trim()).filter(Boolean) }
      : {}),
    ...(parsed.data.dailyBudgetInr !== undefined ? { dailyBudgetInr: Math.round(parsed.data.dailyBudgetInr) } : {}),
    ...(parsed.data.mealsPerDay !== undefined ? { mealsPerDay: parsed.data.mealsPerDay } : {}),
    updatedAt: new Date().toISOString(),
  };
  store.nutritionPrefs![patientId] = updated;
  writeStore(store);
  res.json({ preferences: updated });
});

app.get('/api/nutrition/recipes', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const recipes = (store.customRecipes || []).filter((r) => r.patientId === patientId);
  res.json({ recipes });
});

app.post('/api/nutrition/custom-recipe', (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(100),
    servings: z.number().int().min(1).max(20).default(1),
    dietType: z.enum(['veg', 'non_veg']).default('veg'),
    ingredients: z
      .array(
        z.object({
          foodId: z.string().min(1).max(120),
          grams: z.number().positive().max(5000),
        })
      )
      .min(1)
      .max(30),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please provide a recipe name and valid ingredients.' });

  const store = readStore();
  const patientId = getPatientId(req);
  const dbMap = new Map(store.foodDatabase.map((f) => [f.id, f]));

  let totalWeightG = 0;
  let totalCal = 0;
  let totalPro = 0;
  let totalCarb = 0;
  let totalFat = 0;
  let totalFib = 0;
  let totalCa = 0;
  let totalFe = 0;
  let totalVc = 0;
  let hasNonVeg = parsed.data.dietType === 'non_veg';
  const resolved: CustomRecipeIngredient[] = [];

  for (const ing of parsed.data.ingredients) {
    const food = dbMap.get(ing.foodId);
    if (!food) return res.status(400).json({ error: `Ingredient not found in verified database: ${ing.foodId}` });
    const factor = ing.grams / 100;
    if (food.dietType === 'non_veg') hasNonVeg = true;
    const item: CustomRecipeIngredient = {
      foodId: food.id,
      name: food.name,
      grams: round1(ing.grams),
      calories: Math.round(food.calories * factor),
      proteinG: round1(food.proteinG * factor),
      carbsG: round1(food.carbsG * factor),
      fatG: round1(food.fatG * factor),
      fiberG: round1(food.fiberG * factor),
      calciumMg: round1((food.calciumMg || 0) * factor),
      ironMg: round1((food.ironMg || 0) * factor),
      vitaminCMg: round1((food.vitaminCMg || 0) * factor),
    };
    totalWeightG += item.grams;
    totalCal += food.calories * factor;
    totalPro += food.proteinG * factor;
    totalCarb += food.carbsG * factor;
    totalFat += food.fatG * factor;
    totalFib += food.fiberG * factor;
    totalCa += (food.calciumMg || 0) * factor;
    totalFe += (food.ironMg || 0) * factor;
    totalVc += (food.vitaminCMg || 0) * factor;
    resolved.push(item);
  }

  const id = makeId('recipe');
  const recipe: CustomRecipe = {
    id,
    patientId,
    name: parsed.data.name,
    servings: parsed.data.servings,
    totalWeightG: round1(totalWeightG),
    ingredients: resolved,
    createdAt: new Date().toISOString(),
  };

  if (!store.customRecipes) store.customRecipes = [];
  store.customRecipes.unshift(recipe);

  // Also add normalized per-100g entry to foodDatabase so it can be searched, logged & used in manual plans
  const norm = totalWeightG > 0 ? 100 / totalWeightG : 1;
  const foodEntry: FoodItem = {
    id: `recipe-${id}`,
    code: `REC-${id.slice(-4).toUpperCase()}`,
    name: recipe.name,
    regionalNames: 'Personal Recipe',
    category: 'Personal Recipe',
    dietType: hasNonVeg ? 'non_veg' : 'veg',
    servingSize: '100g edible portion',
    basis: 'per 100g',
    ingredients: resolved.map((r) => `${r.name} (${r.grams}g)`).join(', '),
    calories: Math.round(totalCal * norm),
    carbsG: round1(totalCarb * norm),
    proteinG: round1(totalPro * norm),
    fatG: round1(totalFat * norm),
    fiberG: round1(totalFib * norm),
    calciumMg: round1(totalCa * norm),
    ironMg: round1(totalFe * norm),
    vitaminCMg: round1(totalVc * norm),
    vitamins: `Vit C ${round1(totalVc * norm)}mg (calculated from ingredients)`,
    minerals: `Calcium ${round1(totalCa * norm)}mg, Iron ${round1(totalFe * norm)}mg`,
    suitableFor: ['Personal Recipe'],
    source: 'Personal Recipe',
    dataQuality: 'Calculated from verified DB ingredients',
  };
  store.foodDatabase.unshift(foodEntry);
  writeStore(store);

  res.status(201).json({ recipe, foodItem: foodEntry });
});

app.delete('/api/nutrition/recipes/:id', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const existing = (store.customRecipes || []).find((r) => r.id === req.params.id && r.patientId === patientId);
  if (!existing) return res.status(404).json({ error: 'Recipe not found.' });
  store.customRecipes = (store.customRecipes || []).filter((r) => r.id !== req.params.id);
  store.foodDatabase = store.foodDatabase.filter((f) => f.id !== `recipe-${req.params.id}`);
  writeStore(store);
  res.json({ ok: true });
});

app.post('/api/ai/food-analyze', async (req, res) => {
  const schema = z.object({
    language: z.enum(['en', 'gu', 'hi']).default('en'),
    query: z.string().max(300).optional(),
    imageBase64: z.string().max(10_000_000).optional(),
    mimeType: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.query && !parsed.data.imageBase64)) {
    return res.status(400).json({ error: 'Please upload a meal photo or type a food name.' });
  }
  try {
    const result = await analyzeFoodAI(parsed.data);
    res.json(result);
  } catch (err) {
    handleAiError(res, err);
  }
});

app.post('/api/nutrition/log', (req, res) => {
  const schema = z.object({
    mealType: z.enum(['breakfast', 'lunch', 'snack', 'dinner', 'water']),
    foodName: z.string().min(1).max(160),
    serving: z.string().max(100).default('1 serving'),
    calories: z.number().min(0).max(5000),
    carbsG: z.number().min(0).max(1000).default(0),
    proteinG: z.number().min(0).max(500).default(0),
    fatG: z.number().min(0).max(500).default(0),
    fiberG: z.number().min(0).max(200).default(0),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    isPhotoEstimate: z.boolean().default(false),
    confirmedByUser: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid meal log entry.' });
  const store = readStore();
  const patientId = getPatientId(req);
  const rem = ensurePatientReminders(store, patientId);
  const tz = rem.notificationPrefs.timezone || 'Asia/Kolkata';
  const localDate = parsed.data.date || todayInTimezone(tz);
  const log = {
    id: makeId('flog'),
    patientId,
    ...parsed.data,
    date: localDate,
    createdAt: new Date().toISOString(),
  };
  store.foodLogs.unshift(log);
  writeStore(store);
  res.status(201).json({ log });
});

app.delete('/api/nutrition/log/:id', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const idx = store.foodLogs.findIndex((l) => l.id === req.params.id && l.patientId === patientId);
  if (idx === -1) return res.status(404).json({ error: 'Food log entry not found.' });
  store.foodLogs.splice(idx, 1);
  writeStore(store);
  res.json({ ok: true });
});

app.get('/api/nutrition/progress', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const rem = ensurePatientReminders(store, patientId);
  const tz = rem.notificationPrefs.timezone || 'Asia/Kolkata';
  const daysParam = req.query.range === 'monthly' ? 30 : 7;

  const dateList: string[] = [];
  const now = new Date();
  for (let i = daysParam - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 86_400_000);
    try {
      dateList.push(
        new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
      );
    } catch {
      dateList.push(d.toISOString().slice(0, 10));
    }
  }

  const daily = dateList.map((dateStr) => {
    const logs = store.foodLogs.filter((l) => l.patientId === patientId && l.date === dateStr);
    const calories = Math.round(logs.reduce((s, l) => s + (l.calories || 0), 0));
    const proteinG = round1(logs.reduce((s, l) => s + (l.proteinG || 0), 0));
    const carbsG = round1(logs.reduce((s, l) => s + (l.carbsG || 0), 0));
    const fatG = round1(logs.reduce((s, l) => s + (l.fatG || 0), 0));
    const fiberG = round1(logs.reduce((s, l) => s + (l.fiberG || 0), 0));
    const foodWater = logs.filter((l) => l.mealType === 'water').length;
    const remWater = store.waterLogs.filter(
      (w) => w.patientId === patientId && w.date === dateStr && w.status === 'completed'
    ).length;
    return {
      date: dateStr,
      label: dateStr.slice(5),
      calories,
      proteinG,
      carbsG,
      fatG,
      fiberG,
      waterGlasses: Math.max(foodWater, remWater),
      mealsLogged: logs.filter((l) => l.mealType !== 'water').length,
    };
  });

  const activeDays = daily.filter((d) => d.mealsLogged > 0);
  const avgDenom = activeDays.length || 1;
  res.json({
    range: daysParam === 30 ? 'monthly' : 'weekly',
    timezone: tz,
    daily,
    summary: {
      daysWithLogs: activeDays.length,
      avgCalories: Math.round(activeDays.reduce((s, d) => s + d.calories, 0) / avgDenom),
      avgProteinG: round1(activeDays.reduce((s, d) => s + d.proteinG, 0) / avgDenom),
      avgFiberG: round1(activeDays.reduce((s, d) => s + d.fiberG, 0) / avgDenom),
      totalWaterGlasses: daily.reduce((s, d) => s + d.waterGlasses, 0),
    },
  });
});

app.post('/api/nutrition/diet-plan/manual', (req, res) => {
  const mealEntrySchema = z.object({
    foodId: z.string().min(1).max(120),
    grams: z.number().positive().max(3000),
  });
  const dayInputSchema = z.object({
    day: z.string().min(1).max(40),
    mealTimings: z
      .object({
        breakfast: z.string().optional(),
        morningSnack: z.string().optional(),
        lunch: z.string().optional(),
        snack: z.string().optional(),
        dinner: z.string().optional(),
      })
      .optional(),
    meals: z.object({
      breakfast: z.array(mealEntrySchema).max(15).default([]),
      morningSnack: z.array(mealEntrySchema).max(15).default([]),
      lunch: z.array(mealEntrySchema).max(15).default([]),
      snack: z.array(mealEntrySchema).max(15).default([]),
      dinner: z.array(mealEntrySchema).max(15).default([]),
    }),
  });
  const schema = z.object({
    title: z.string().trim().min(2).max(120).default('My Weekly Timetable'),
    goal: z.string().max(80).default('Weight maintenance'),
    conditions: z.array(z.string().max(80)).max(15).default([]),
    dietType: z.string().max(60).default('Vegetarian'),
    notes: z.string().max(600).default(''),
    days: z.array(dayInputSchema).min(1).max(7),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please fill in valid weekly timetable entries.' });

  const store = readStore();
  const patientId = getPatientId(req);
  const dbMap = new Map(store.foodDatabase.map((f) => [f.id, f]));

  const computeSlot = (entries: Array<{ foodId: string; grams: number }>) => {
    const names: string[] = [];
    let cal = 0, pro = 0, carb = 0, fat = 0, fib = 0, ca = 0, fe = 0, vc = 0;
    for (const e of entries) {
      const f = dbMap.get(e.foodId);
      if (!f) continue;
      const factor = e.grams / 100;
      names.push(`${f.name} (${round1(e.grams)}g)`);
      cal += f.calories * factor;
      pro += f.proteinG * factor;
      carb += f.carbsG * factor;
      fat += f.fatG * factor;
      fib += f.fiberG * factor;
      ca += (f.calciumMg || 0) * factor;
      fe += (f.ironMg || 0) * factor;
      vc += (f.vitaminCMg || 0) * factor;
    }
    return { text: names.join(' + ') || '—', names: entries.map((e) => dbMap.get(e.foodId)?.name).filter(Boolean) as string[], cal, pro, carb, fat, fib, ca, fe, vc };
  };

  const builtDays: DietPlanDay[] = parsed.data.days.map((d) => {
    const bf = computeSlot(d.meals.breakfast);
    const ms = computeSlot(d.meals.morningSnack);
    const ln = computeSlot(d.meals.lunch);
    const sn = computeSlot(d.meals.snack);
    const dn = computeSlot(d.meals.dinner);
    const keyFoods = Array.from(new Set([...bf.names, ...ms.names, ...ln.names, ...sn.names, ...dn.names])).slice(0, 8);
    return {
      day: d.day,
      breakfast: bf.text,
      morningSnack: ms.text,
      lunch: ln.text,
      snack: sn.text,
      dinner: dn.text,
      mealTimings: {
        breakfast: d.mealTimings?.breakfast || '08:00',
        morningSnack: d.mealTimings?.morningSnack || '11:00',
        lunch: d.mealTimings?.lunch || '13:30',
        snack: d.mealTimings?.snack || '17:00',
        dinner: d.mealTimings?.dinner || '20:00',
      },
      totalCalories: Math.round(bf.cal + ms.cal + ln.cal + sn.cal + dn.cal),
      proteinG: round1(bf.pro + ms.pro + ln.pro + sn.pro + dn.pro),
      carbsG: round1(bf.carb + ms.carb + ln.carb + sn.carb + dn.carb),
      fatG: round1(bf.fat + ms.fat + ln.fat + sn.fat + dn.fat),
      fiberG: round1(bf.fib + ms.fib + ln.fib + sn.fib + dn.fib),
      calciumMg: round1(bf.ca + ms.ca + ln.ca + sn.ca + dn.ca),
      ironMg: round1(bf.fe + ms.fe + ln.fe + sn.fe + dn.fe),
      vitaminCMg: round1(bf.vc + ms.vc + ln.vc + sn.vc + dn.vc),
      keyFoods,
    };
  });

  const denom = builtDays.length || 1;
  const avgCal = Math.round(builtDays.reduce((s, d) => s + d.totalCalories, 0) / denom);
  const avgPro = Math.round(builtDays.reduce((s, d) => s + (d.proteinG || 0), 0) / denom);
  const avgCarb = Math.round(builtDays.reduce((s, d) => s + (d.carbsG || 0), 0) / denom);
  const avgFat = Math.round(builtDays.reduce((s, d) => s + (d.fatG || 0), 0) / denom);
  const avgFib = Math.round(builtDays.reduce((s, d) => s + (d.fiberG || 0), 0) / denom);

  const conditions = parsed.data.conditions.filter((c) => c && c.toLowerCase() !== 'none');
  const record: DietPlan = {
    id: makeId('diet'),
    patientId,
    createdAt: new Date().toISOString(),
    sourceType: 'manual',
    title: parsed.data.title,
    goal: parsed.data.goal,
    condition: conditions.length > 0 ? conditions.join(', ') : 'None',
    conditions,
    dietType: parsed.data.dietType,
    weeksCount: 1,
    dailyCalories: avgCal,
    proteinTargetG: avgPro,
    carbsTargetG: avgCarb,
    fatTargetG: avgFat,
    fiberTargetG: avgFib,
    focusNutrients: ['Verified IFCT/Gopalan DB calculation'],
    notes:
      parsed.data.notes.trim() ||
      'Created manually by you. Nutrition values are calculated strictly from Svayu’s verified Indian Food Database (IFCT 2017 & Gopalan 2004). Confirm therapeutic diets with your doctor or registered dietitian.',
    days: builtDays,
    weeks: [
      {
        weekNumber: 1,
        theme: parsed.data.title,
        targetFocus: 'Self-planned weekly timetable (exact database values)',
        days: builtDays,
      },
    ],
    groundedFoodCount: store.foodDatabase.length,
  };

  store.dietPlans.unshift(record);
  writeStore(store);
  res.status(201).json({ plan: record });
});

app.put('/api/nutrition/diet-plan/:id', (req, res) => {
  const schema = z.object({
    title: z.string().trim().min(2).max(120).optional(),
    weekNumber: z.number().int().min(1).max(4).optional(),
    dayIndex: z.number().int().min(0).max(6).optional(),
    mealSlot: z.enum(['breakfast', 'morningSnack', 'lunch', 'snack', 'dinner']).optional(),
    mealText: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid diet plan update.' });

  const store = readStore();
  const patientId = getPatientId(req);
  const plan = store.dietPlans.find((p) => p.id === req.params.id && p.patientId === patientId);
  if (!plan) return res.status(404).json({ error: 'Diet plan not found.' });

  if (parsed.data.title) plan.title = parsed.data.title;
  if (
    parsed.data.dayIndex !== undefined &&
    parsed.data.mealSlot &&
    parsed.data.mealText !== undefined
  ) {
    const weekIdx = Math.max(0, (parsed.data.weekNumber || 1) - 1);
    const targetWeek = plan.weeks?.[weekIdx];
    if (targetWeek?.days?.[parsed.data.dayIndex]) {
      targetWeek.days[parsed.data.dayIndex][parsed.data.mealSlot] = parsed.data.mealText;
    }
    if (weekIdx === 0 && plan.days?.[parsed.data.dayIndex]) {
      plan.days[parsed.data.dayIndex][parsed.data.mealSlot] = parsed.data.mealText;
    }
  }

  writeStore(store);
  res.json({ plan });
});

app.delete('/api/nutrition/diet-plan/:id', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const before = store.dietPlans.length;
  store.dietPlans = store.dietPlans.filter((p) => !(p.id === req.params.id && p.patientId === patientId));
  if (store.dietPlans.length === before) return res.status(404).json({ error: 'Diet plan not found.' });
  writeStore(store);
  res.json({ ok: true });
});

app.post('/api/nutrition/diet-plan/:id/apply-reminders', (req, res) => {
  const schema = z.object({
    weekNumber: z.number().int().min(1).max(4).default(1),
    dayIndex: z.number().int().min(0).max(6).default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid reminder day selection.' });

  const store = readStore();
  const patientId = getPatientId(req);
  const plan = store.dietPlans.find((p) => p.id === req.params.id && p.patientId === patientId);
  if (!plan) return res.status(404).json({ error: 'Diet plan not found.' });

  const week = plan.weeks?.[parsed.data.weekNumber - 1] || plan.weeks?.[0];
  const day = week?.days?.[parsed.data.dayIndex] || plan.days?.[parsed.data.dayIndex];
  if (!day) return res.status(404).json({ error: 'Selected day not found in plan.' });

  ensurePatientReminders(store, patientId);
  const mappings: Array<{ mealType: DietReminderSchedule['mealType']; food: string; time: string }> = [
    { mealType: 'breakfast', food: day.breakfast, time: day.mealTimings?.breakfast || '08:00' },
    { mealType: 'mid_morning', food: day.morningSnack || '', time: day.mealTimings?.morningSnack || '11:00' },
    { mealType: 'lunch', food: day.lunch, time: day.mealTimings?.lunch || '13:30' },
    { mealType: 'evening_snack', food: day.snack, time: day.mealTimings?.snack || '17:00' },
    { mealType: 'dinner', food: day.dinner, time: day.mealTimings?.dinner || '20:00' },
  ];

  let applied = 0;
  for (const m of mappings) {
    if (!m.food || m.food === '—') continue;
    const target = store.dietReminders.find((r) => r.patientId === patientId && r.mealType === m.mealType);
    if (target) {
      target.recommendedFood = m.food;
      target.time = /^\d{2}:\d{2}$/.test(m.time) ? m.time : target.time;
      target.enabled = true;
      target.updatedAt = new Date().toISOString();
      applied += 1;
    }
  }
  writeStore(store);

  res.json({
    applied,
    day: day.day,
    dietReminders: store.dietReminders.filter((d) => d.patientId === patientId),
  });
});

app.post('/api/ai/diet-plan', async (req, res) => {
  const schema = z.object({
    language: z.enum(['en', 'gu', 'hi']).default('en'),
    title: z.string().max(120).optional(),
    age: z.number().int().min(1).max(120).optional(),
    sex: z.string().max(30).optional(),
    heightCm: z.number().positive().max(260).nullable().optional(),
    weightKg: z.number().positive().max(400).nullable().optional(),
    goal: z.string().max(80).default('Weight maintenance'),
    condition: z.string().max(150).default('None'),
    conditions: z.array(z.string().max(80)).max(15).optional(),
    dietType: z.string().max(60).default('Vegetarian'),
    cuisineFocus: z.string().max(60).default('Gujarati'),
    allergies: z.array(z.string().max(60)).max(30).optional(),
    dislikedFoods: z.array(z.string().max(60)).max(40).optional(),
    preferredFoods: z.array(z.string().max(60)).max(40).optional(),
    dailyBudgetInr: z.number().min(20).max(10000).optional(),
    mealsPerDay: z.number().int().min(2).max(7).default(5),
    activityLevel: z.string().max(40).default('Moderate'),
    weeksCount: z.number().int().min(1).max(4).default(1),
    kidneyContext: z
      .object({
        stage: z.string().max(60).default(''),
        onDialysis: z.boolean().default(false),
        labNotes: z.string().max(300).default(''),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid diet plan inputs.' });

  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);

  const mergedConditions = Array.from(
    new Set(
      [
        ...(parsed.data.conditions || []),
        ...(parsed.data.condition && parsed.data.condition.toLowerCase() !== 'none' ? [parsed.data.condition] : []),
      ].filter((c) => c && c.toLowerCase() !== 'none')
    )
  );
  const allergies = parsed.data.allergies ?? profile.allergies;
  const activeMeds = store.medicines
    .filter((m) => m.patientId === patientId && !m.discontinued)
    .map((m) => `${m.name}${m.strength || m.prescribedDose ? ` (${[m.strength, m.prescribedDose].filter(Boolean).join(', ')})` : ''}`);
  const reportsSummary = store.medicalReports
    .filter((r) => r.patientId === patientId)
    .slice(0, 3)
    .map((r) => `${r.reportType} (${r.reportDate}): ${r.aiExplanation.slice(0, 120)}`)
    .join(' | ');

  try {
    const plan = await generateDietPlanAI({
      language: parsed.data.language,
      age: parsed.data.age ?? profile.age,
      sex: parsed.data.sex ?? profile.sex,
      heightCm: parsed.data.heightCm ?? profile.heightCm,
      weightKg: parsed.data.weightKg ?? profile.weightKg,
      goal: parsed.data.goal,
      condition: mergedConditions[0] || 'None',
      conditions: mergedConditions,
      dietType: parsed.data.dietType,
      cuisineFocus: parsed.data.cuisineFocus,
      allergies,
      dislikedFoods: parsed.data.dislikedFoods,
      preferredFoods: parsed.data.preferredFoods,
      dailyBudgetInr: parsed.data.dailyBudgetInr,
      mealsPerDay: parsed.data.mealsPerDay,
      activityLevel: parsed.data.activityLevel,
      weeksCount: parsed.data.weeksCount,
      kidneyContext: parsed.data.kidneyContext,
      currentMedications: activeMeds,
      reportsSummary,
      foodDatabase: store.foodDatabase,
    });
    const record: DietPlan = {
      id: makeId('diet'),
      patientId,
      createdAt: new Date().toISOString(),
      title: parsed.data.title || `${parsed.data.goal} (${parsed.data.weeksCount}W AI Plan)`,
      goal: parsed.data.goal,
      condition: mergedConditions.length > 0 ? mergedConditions.join(', ') : 'None',
      conditions: mergedConditions,
      dietType: parsed.data.dietType,
      cuisineFocus: parsed.data.cuisineFocus,
      allergies,
      dislikedFoods: parsed.data.dislikedFoods,
      dailyBudgetInr: parsed.data.dailyBudgetInr,
      mealsPerDay: parsed.data.mealsPerDay,
      kidneyContext: parsed.data.kidneyContext,
      ...plan,
    };
    store.dietPlans.unshift(record);
    writeStore(store);
    res.status(201).json({ plan: record });
  } catch (err) {
    handleAiError(res, err);
  }
});

// ---------- Module 5: Gujarat Hospital Directory ----------
app.get('/api/hospitals', (req, res) => {
  const store = readStore();
  const q = String(req.query.q || '').toLowerCase().trim();
  const district = String(req.query.district || 'all');
  const specialty = String(req.query.specialty || 'all').toLowerCase();
  const type = String(req.query.type || 'all');
  const verifiedOnly = String(req.query.verifiedOnly || 'false') === 'true';

  const hospitals = store.hospitals.filter((h) => {
    const matchDist = district === 'all' || h.district === district;
    const matchType = type === 'all' || h.type === type;
    const matchSpec =
      specialty === 'all' ||
      h.specialties.some((s) => s.toLowerCase().includes(specialty)) ||
      h.departments.some((d) => d.toLowerCase().includes(specialty));
    const matchVer = !verifiedOnly || h.verificationStatus === 'verified';
    const matchQ =
      !q ||
      h.name.toLowerCase().includes(q) ||
      h.district.toLowerCase().includes(q) ||
      h.specialties.some((s) => s.toLowerCase().includes(q)) ||
      h.departments.some((d) => d.toLowerCase().includes(q));
    return matchDist && matchType && matchSpec && matchVer && matchQ;
  });

  // Sort verified first, never paid placement
  hospitals.sort((a, b) => {
    if (a.verificationStatus === 'verified' && b.verificationStatus !== 'verified') return -1;
    if (b.verificationStatus === 'verified' && a.verificationStatus !== 'verified') return 1;
    return a.name.localeCompare(b.name);
  });

  res.json({ hospitals, districts: GUJARAT_DISTRICTS });
});

// ---------- Module 14: Personal Health Vitals Monitoring ----------
const vitalSchema = z.object({
  type: z.enum([
    'heart_rate',
    'blood_pressure',
    'temperature',
    'blood_glucose',
    'weight',
    'height',
    'bmi',
    'spo2',
  ]),
  value: z.number().finite().positive(),
  valueSecondary: z.number().finite().positive().optional(),
  unit: z.string().max(24),
  measuredAt: z.string().optional(),
  source: z.enum(['self_reported', 'doctor_entered', 'device']).default('self_reported'),
  enteredBy: z.string().max(120).optional(),
  deviceName: z.string().max(120).optional(),
  context: z.string().max(100).optional(),
  notes: z.string().max(300).optional(),
});

app.post('/api/vitals', (req, res) => {
  const parsed = vitalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter a valid measurement value.' });

  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);

  // If doctor entry, verify patient consent
  if (parsed.data.source === 'doctor_entered' && !profile.doctorAccessConsent) {
    return res.status(403).json({ error: 'Patient has not authorized doctor access.' });
  }

  const measuredAt = parsed.data.measuredAt || new Date().toISOString();
  const record: VitalRecord = {
    id: makeId('vit'),
    patientId,
    type: parsed.data.type as VitalType,
    value: parsed.data.value,
    valueSecondary: parsed.data.valueSecondary,
    unit: parsed.data.unit,
    measuredAt,
    source: parsed.data.source,
    enteredBy:
      parsed.data.enteredBy ||
      (parsed.data.source === 'doctor_entered' ? 'Authorized Doctor' : profile.fullName || 'Patient (self-reported)'),
    deviceName: parsed.data.deviceName,
    context: parsed.data.context,
    notes: parsed.data.notes,
    createdAt: new Date().toISOString(),
  };

  store.vitals.unshift(record);

  // Update height/weight & auto-calculate BMI record cleanly without overwriting history
  let autoBmi: VitalRecord | null = null;
  if (record.type === 'height') profile.heightCm = record.value;
  if (record.type === 'weight') profile.weightKg = record.value;
  if ((record.type === 'height' || record.type === 'weight') && profile.heightCm && profile.weightKg) {
    const hMeters = profile.heightCm / 100;
    const bmiVal = Number((profile.weightKg / (hMeters * hMeters)).toFixed(1));
    autoBmi = {
      id: makeId('vit'),
      patientId,
      type: 'bmi',
      value: bmiVal,
      unit: 'kg/m²',
      measuredAt,
      source: record.source,
      enteredBy: 'Auto-calculated from Height & Weight',
      context: `H: ${profile.heightCm} cm, W: ${profile.weightKg} kg`,
      createdAt: new Date().toISOString(),
    };
    store.vitals.unshift(autoBmi);
  }

  const labelMap: Record<VitalType, string> = {
    heart_rate: 'Heart Rate',
    blood_pressure: 'Blood Pressure',
    temperature: 'Temperature',
    blood_glucose: 'Blood Glucose',
    weight: 'Weight',
    height: 'Height',
    bmi: 'BMI',
    spo2: 'SpO2',
  };
  const valStr =
    record.type === 'blood_pressure' && record.valueSecondary
      ? `${record.value}/${record.valueSecondary} ${record.unit}`
      : `${record.value} ${record.unit}`;

  store.timelineEvents.unshift({
    id: makeId('tl'),
    patientId,
    date: measuredAt,
    category: 'vital',
    title: `${labelMap[record.type]}: ${valStr}`,
    detail: `Source: ${record.source === 'doctor_entered' ? 'Doctor entered' : record.source === 'device' ? 'Device' : 'Self-reported'}${record.context ? ` · ${record.context}` : ''}`,
    source: record.enteredBy,
  });

  if (record.source === 'doctor_entered') {
    addAuditLog(store, 'doctor', record.enteredBy, 'DOCTOR_VITAL_ENTRY', patientId, `Added ${labelMap[record.type]} ${valStr}`);
  }

  writeStore(store);
  res.status(201).json({ vital: record, autoBmi, profile });
});

app.delete('/api/vitals/:id', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const existing = store.vitals.find((v) => v.id === req.params.id && v.patientId === patientId);
  if (!existing) return res.status(404).json({ error: 'Reading not found.' });
  store.vitals = store.vitals.filter((v) => v.id !== req.params.id);
  addAuditLog(store, 'patient', 'Patient', 'VITAL_DELETE', patientId, `Removed ${existing.type} reading`);
  writeStore(store);
  res.json({ ok: true });
});

app.post('/api/ai/vitals-analysis', async (req, res) => {
  const schema = z.object({ language: z.enum(['en', 'gu', 'hi']).default('en') });
  const parsed = schema.safeParse(req.body);
  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);
  const patientVitals = store.vitals
    .filter((v) => v.patientId === patientId)
    .sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime());

  if (patientVitals.length === 0) {
    return res.status(400).json({ error: 'Please record at least one vital reading before requesting AI analysis.' });
  }
  try {
    const analysis = await analyzeVitalsAI({
      language: parsed.success ? parsed.data.language : 'en',
      age: profile.age,
      sex: profile.sex,
      conditions: profile.existingConditions,
      vitals: patientVitals,
    });
    res.json(analysis);
  } catch (err) {
    handleAiError(res, err);
  }
});

// ---------- Module 6: Doctor Consultation Summary ----------
app.post('/api/ai/doctor-summary', async (req, res) => {
  const schema = z.object({ language: z.enum(['en', 'gu', 'hi']).default('en') });
  const parsed = schema.safeParse(req.body);
  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);

  const symptoms = store.symptomHistory.filter((s) => s.patientId === patientId).slice(0, 10);
  const reports = store.medicalReports.filter((r) => r.patientId === patientId).slice(0, 10);
  const meds = store.medicines.filter((m) => m.patientId === patientId);
  const vitals = store.vitals
    .filter((v) => v.patientId === patientId)
    .sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime())
    .slice(0, 25);

  try {
    const generated = await generateDoctorSummaryAI({
      language: parsed.success ? parsed.data.language : 'en',
      profileSummary: `Name: ${profile.fullName || 'Not entered'}, Age: ${profile.age}, Sex: ${profile.sex}, Blood Group: ${profile.bloodGroup || 'Unknown'}, District: ${profile.district}, Allergies: ${profile.allergies.join(', ') || 'None listed'}, Conditions: ${profile.existingConditions.join(', ') || 'None listed'}.`,
      symptomsSummary: symptoms.map((s) => `${s.createdAt.slice(0, 10)} (${s.bodyLocation}, ${s.severity}): ${s.symptoms}`).join('\n') || 'None recorded',
      reportsSummary:
        reports
          .map(
            (r) =>
              `${r.reportDate} ${r.title}: ${r.extractedFacts
                .map((f) => `${f.testName}=${f.result}${f.unit} [${f.status}]`)
                .join(', ')}`
          )
          .join('\n') || 'None uploaded',
      medicinesSummary: meds.map((m) => `${m.name} ${m.strength} (${m.prescribedDose}, ${m.slots.join('/')}) [${m.active ? 'active' : 'past'}]`).join('\n') || 'None recorded',
      vitalsSummary: vitals.map((v) => `${v.measuredAt.slice(0, 10)} ${v.type}=${v.value}${v.valueSecondary ? '/' + v.valueSecondary : ''} ${v.unit} (${v.source})`).join('\n') || 'None recorded',
    });

    const summary = {
      id: makeId('sum'),
      patientId,
      createdAt: new Date().toISOString(),
      ...generated,
      approvedByPatient: false,
    };
    store.doctorSummaries.unshift(summary);
    store.timelineEvents.unshift({
      id: makeId('tl'),
      patientId,
      date: summary.createdAt,
      category: 'doctor_visit',
      title: 'Doctor Visit Summary prepared',
      detail: 'Ready for patient review and approval before sharing.',
      source: 'Svayu Summary Engine',
    });
    writeStore(store);
    res.status(201).json({ summary });
  } catch (err) {
    handleAiError(res, err);
  }
});

app.patch('/api/doctor-summary/:id/approve', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const sum = store.doctorSummaries.find((s) => s.id === req.params.id && s.patientId === patientId);
  if (!sum) return res.status(404).json({ error: 'Summary not found.' });
  sum.approvedByPatient = true;
  addAuditLog(store, 'patient', 'Patient', 'SUMMARY_APPROVED', sum.id, 'Approved Doctor Visit Summary for sharing');
  writeStore(store);
  res.json({ summary: sum });
});

// ---------- Module 8: Admin Panel (Audited, NO unrestricted private records) ----------
function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const session = getSession(req);
  if (!session || session.role !== 'admin') {
    return res.status(403).json({ error: 'Admin verification required.' });
  }
  next();
}

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const store = readStore();
  // Privacy rule: Admin sees aggregate counts and reference registries only — NEVER private symptom notes or reports!
  res.json({
    metrics: {
      registeredAccounts: store.users.length,
      totalHospitals: store.hospitals.length,
      verifiedHospitals: store.hospitals.filter((h) => h.verificationStatus === 'verified').length,
      pendingHospitals: store.hospitals.filter((h) => h.verificationStatus === 'pending').length,
      foodItems: store.foodDatabase.length,
      medicineRefs: store.medicineReference.length,
      districtsCovered: new Set(store.hospitals.map((h) => h.district)).size,
    },
    hospitals: store.hospitals,
    medicineReference: store.medicineReference,
    auditLogs: store.auditLogs.slice(0, 60),
  });
});

app.patch('/api/admin/hospitals/:id/verify', requireAdmin, (req, res) => {
  const schema = z.object({ status: z.enum(['verified', 'pending', 'unverified']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });
  const store = readStore();
  const hosp = store.hospitals.find((h) => h.id === req.params.id);
  if (!hosp) return res.status(404).json({ error: 'Hospital not found.' });
  hosp.verificationStatus = parsed.data.status;
  hosp.verifiedAt = parsed.data.status === 'verified' ? new Date().toISOString().slice(0, 10) : undefined;
  addAuditLog(store, 'admin', 'Admin', 'HOSPITAL_VERIFICATION', hosp.name, `Set status to ${parsed.data.status}`);
  writeStore(store);
  res.json({ hospital: hosp });
});

app.post('/api/admin/hospitals', requireAdmin, (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(160),
    type: z.enum(['Government', 'Private', 'Multispecialty', 'Super-specialty', 'Medical College', 'CHC', 'PHC']),
    district: z.string().min(2).max(60),
    address: z.string().min(4).max(240),
    phone: z.string().min(5).max(40),
    opdTimings: z.string().default('Mon-Sat 9:00 AM - 1:00 PM'),
    emergencyAvailable: z.boolean().default(true),
    specialties: z.array(z.string()).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please complete all hospital fields.' });
  const store = readStore();
  const hosp = {
    id: makeId('hosp'),
    ...parsed.data,
    departments: parsed.data.specialties,
    doctors: ['OPD Duty Specialists'],
    lat: 23.0225,
    lng: 72.5714,
    verificationStatus: 'pending' as const,
    sourceRef: 'Admin entry (pending verification)',
  };
  store.hospitals.unshift(hosp);
  addAuditLog(store, 'admin', 'Admin', 'HOSPITAL_ADD', hosp.name, `Added hospital in ${hosp.district}`);
  writeStore(store);
  res.status(201).json({ hospital: hosp });
});

app.get('/api/admin/hospitals/sample-csv', requireAdmin, (_req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="svayu-hospitals-sample.csv"');
  res.send(SAMPLE_HOSPITAL_CSV);
});

app.post('/api/admin/hospitals/bulk-csv', requireAdmin, (req, res) => {
  const schema = z.object({
    csvText: z.string().min(10).max(2_000_000),
    defaultVerificationStatus: z.enum(['verified', 'pending', 'unverified']).default('pending'),
    updateDuplicates: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please upload a valid CSV file (up to 2 MB).' });
  }

  const extracted = extractHospitalsFromCSV(parsed.data.csvText, parsed.data.defaultVerificationStatus, 1000);
  if (extracted.valid.length === 0) {
    return res.status(400).json({
      error: extracted.errors[0]?.reason || 'No valid hospital rows found in CSV.',
      errors: extracted.errors.slice(0, 20),
    });
  }

  const store = readStore();
  const existingMap = new Map<string, number>();
  store.hospitals.forEach((h, idx) => {
    existingMap.set(`${h.name.trim().toLowerCase()}|${h.district.trim().toLowerCase()}`, idx);
  });

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  const newEntries = [];
  for (const row of extracted.valid) {
    const dedupeKey = `${row.name.trim().toLowerCase()}|${row.district.trim().toLowerCase()}`;
    const existingIdx = existingMap.get(dedupeKey);
    if (existingIdx !== undefined) {
      if (parsed.data.updateDuplicates && existingIdx >= 0) {
        const current = store.hospitals[existingIdx];
        store.hospitals[existingIdx] = {
          ...current,
          ...row,
          id: current.id,
        };
        updatedCount += 1;
      } else {
        skippedCount += 1;
      }
      continue;
    }

    const record = {
      id: makeId('hosp'),
      ...row,
    };
    newEntries.push(record);
    existingMap.set(dedupeKey, -1); // prevent duplicates within same CSV
    addedCount += 1;
  }

  if (newEntries.length > 0) {
    store.hospitals.unshift(...newEntries);
  }

  addAuditLog(
    store,
    'admin',
    'Admin',
    'HOSPITAL_BULK_IMPORT',
    'hospitals',
    `CSV import: added ${addedCount}, updated ${updatedCount}, skipped ${skippedCount}, errors ${extracted.errors.length}`
  );
  writeStore(store);

  res.status(201).json({
    totalRows: extracted.totalRows,
    addedCount,
    updatedCount,
    skippedCount,
    errorCount: extracted.errors.length,
    errors: extracted.errors.slice(0, 25),
    totalHospitals: store.hospitals.length,
  });
});

// Explicit Patient-Consented Doctor View (audit logged!)
app.get('/api/doctor/patient-view', (req, res) => {
  const store = readStore();
  const patientId = getPatientId(req);
  const profile = ensureProfile(store, patientId);
  if (!profile.doctorAccessConsent) {
    return res.status(403).json({
      error: 'Patient has disabled Doctor Access Consent. Enable it inside Profile & Privacy to preview Doctor View.',
    });
  }
  addAuditLog(store, 'doctor', 'Authorized Doctor', 'DOCTOR_READ', patientId, 'Viewed consented patient vitals & summaries');
  writeStore(store);
  res.json({
    profile: {
      fullName: profile.fullName || 'Patient',
      age: profile.age,
      sex: profile.sex,
      bloodGroup: profile.bloodGroup,
      district: profile.district,
      allergies: profile.allergies,
      existingConditions: profile.existingConditions,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
    },
    vitals: store.vitals
      .filter((v) => v.patientId === patientId)
      .sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime()),
    reports: store.medicalReports.filter((r) => r.patientId === patientId),
    medicines: store.medicines.filter((m) => m.patientId === patientId),
    summaries: store.doctorSummaries.filter((s) => s.patientId === patientId),
    auditLogs: store.auditLogs.filter((l) => l.actorRole === 'doctor' || l.target === patientId).slice(0, 20),
  });
});

// Family Medicine Reminder & Management System (RBAC, OTP, Encryption, Cross-Device SSE)
app.use('/api/family', createFamilyRouter());

// Start Vite dev middleware or serve production dist/
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    startFamilyDispatcher();
    console.log(`Svayu server running on http://localhost:${PORT}`);
  });
}

startServer();
