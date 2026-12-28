import express from 'express';
import { z } from 'zod';
import { detectEmergencySymptom, runMedicalAssistant, synthesizeSpeechAI } from '../ai.ts';
import { getPatientId } from '../middleware/auth.ts';
import { findRecords, foodsFor, loadForPatient } from '../repositories/records.ts';
import { asPromptText, EMERGENCY_GUIDE, findKnowledge, toSources } from '../knowledge/index.ts';
import { handleAiError } from '../services/aiErrors.ts';
import { emergencyAnswer, finishAssessment, knownPerson, missingFacts } from '../services/assessment.ts';
import { ensureProfile } from '../services/patientDefaults.ts';
import { route } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';

const router = express.Router();
export default router;

router.post(
  '/ai/assistant',
  route(
    async (req, res) => {
      const schema = z.object({
        language: z.enum(['en', 'gu', 'hi']).default('en'),
        message: z.string().min(1).max(2000),
        bodyLocation: z.string().max(100).default('General'),
        duration: z.string().max(100).default(''),
        severity: z.enum(['mild', 'moderate', 'severe']).default('mild'),
        associatedSymptoms: z.string().max(500).default(''),
        age: z.number().int().min(0).max(120).optional(),
        riskFactors: z.string().max(500).default(''),
        history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(4000) })).default([]),
        forceAnalysis: z.boolean().optional(),
        imageBase64: z.string().max(10_000_000).optional(),
        mimeType: z.string().max(80).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Please describe your symptom clearly.' });

      const patientId = getPatientId(req);
      const store = await loadForPatient(
        patientId,
        ['patientProfiles', 'medicines'],
        ['symptomHistory', 'timelineEvents'],
      );
      const profile = ensureProfile(store, patientId);

      // Step 1: Immediate deterministic emergency check (never delay for AI!)
      const emergency = detectEmergencySymptom(
        [parsed.data.message, parsed.data.associatedSymptoms, parsed.data.riskFactors].join(' '),
        parsed.data.history
          .filter((h) => h.role === 'user')
          .map((h) => h.text)
          .join(' '),
      );
      const severeInChest = parsed.data.severity === 'severe' && /chest/i.test(parsed.data.bodyLocation);
      if (emergency.isEmergency || severeInChest) {
        const answer = emergencyAnswer(parsed.data.language, parsed.data.message);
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
          aiSummary: answer.reply,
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
        await store.save();

        return res.json({ ...answer, sources: toSources([EMERGENCY_GUIDE]) });
      }

      try {
        const activeMeds = store.medicines.filter((m) => m.active).map((m) => `${m.name} ${m.strength}`);

        const knowledge = await findKnowledge(
          [
            parsed.data.message,
            parsed.data.associatedSymptoms,
            ...parsed.data.history.filter((h) => h.role === 'user').map((h) => h.text),
          ].join(' '),
          parsed.data.language,
        );
        const person = knownPerson(profile, parsed.data.age);
        const answer = await runMedicalAssistant({
          trustedInformation: asPromptText(knowledge),
          ...parsed.data,
          ...person,
          existingConditions: profile.existingConditions,
          currentMedications: activeMeds,
          allergies: profile.allergies,
          medicineReference: await findRecords('medicineReference', {}),
          foodDatabase: await foodsFor(patientId),
        });
        const aiReply = finishAssessment(answer, {
          missing: missingFacts(
            {
              age: person.age,
              duration: parsed.data.duration,
              history: profile.existingConditions,
              allergies: profile.allergies,
              medicines: activeMeds,
            },
            parsed.data.language,
          ),
          severity: parsed.data.severity,
          language: parsed.data.language,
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
          await store.save();
        }

        res.json({ ...aiReply, sources: aiReply.stage === 'followup' ? [] : toSources(knowledge) });
      } catch (err) {
        handleAiError(res, err);
      }
    },
    { retry: false },
  ),
);

router.post(
  '/ai/tts',
  route(
    async (req, res) => {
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
    },
    { retry: false },
  ),
);
