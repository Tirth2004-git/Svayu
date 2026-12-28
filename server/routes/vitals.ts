import express from 'express';
import { z } from 'zod';
import { analyzeVitalsAI } from '../ai.ts';
import { findKnowledge, toSources } from '../knowledge/index.ts';
import { getPatientId } from '../middleware/auth.ts';
import { loadForPatient } from '../repositories/records.ts';
import { handleAiError } from '../services/aiErrors.ts';
import { knownPerson } from '../services/assessment.ts';
import { recentAlert } from '../services/emergency.ts';
import { ensureProfile } from '../services/patientDefaults.ts';
import { vitalProblem, vitalSchema, addOwnVital, removeVital } from '../services/vitals.ts';
import { route } from '../utils/http.ts';

const router = express.Router();
export default router;

router.post(
  '/vitals',
  route(async (req, res) => {
    const parsed = vitalSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: vitalProblem(parsed.error) });
    res.status(201).json(await addOwnVital(getPatientId(req), parsed.data));
  }),
);

router.delete(
  '/vitals/:id',
  route(async (req, res) => {
    res.json(await removeVital(getPatientId(req), req.params.id));
  }),
);

router.post(
  '/ai/vitals-analysis',
  route(
    async (req, res) => {
      const schema = z.object({ language: z.enum(['en', 'gu', 'hi']).default('en') });
      const parsed = schema.safeParse(req.body);
      const patientId = getPatientId(req);
      const store = await loadForPatient(patientId, ['patientProfiles', ['vitals', 300]]);
      const profile = ensureProfile(store, patientId);
      const patientVitals = store.vitals.sort(
        (a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime(),
      );

      if (patientVitals.length === 0) {
        return res
          .status(400)
          .json({ error: 'Please record at least one vital reading before requesting AI analysis.' });
      }
      const language = parsed.success ? parsed.data.language : 'en';
      const alert = recentAlert(patientVitals);
      try {
        const analysis = await analyzeVitalsAI({
          language,
          ...knownPerson(profile),
          conditions: profile.existingConditions,
          vitals: patientVitals,
        });
        const readings = [...new Set(patientVitals.map((v) => v.type))].join(' ');
        res.json({
          ...analysis,
          urgentFlag: alert?.level === 'emergency' ? true : analysis.urgentFlag,
          alert,
          sources: toSources(await findKnowledge(readings, language)),
        });
      } catch (err) {
        // A dangerous reading is reported even when the AI cannot answer
        if (alert) {
          return res.json({
            overview: alert.message[language],
            urgentFlag: alert.level === 'emergency',
            trends: [],
            abnormalReadings: [],
            nextSteps: [],
            alert,
            sources: [],
          });
        }
        handleAiError(res, err);
      }
    },
    { retry: false },
  ),
);
