import express from 'express';
import { z } from 'zod';
import { analyzeMedicalReportAI, generateDoctorSummaryAI } from '../ai.ts';
import { asPromptText } from '../knowledge/index.ts';
import { panelsFor, toItems } from '../knowledge/library/index.ts';
import { getPatientId } from '../middleware/auth.ts';
import { loadForPatient } from '../repositories/records.ts';
import { handleAiError } from '../services/aiErrors.ts';
import { knownPerson } from '../services/assessment.ts';
import { ensureProfile } from '../services/patientDefaults.ts';
import { removeReport } from '../services/reports.ts';
import { approveSummary } from '../services/summaries.ts';
import { tryStoreUpload } from '../services/uploads.ts';
import type { MedicalReport } from '../types.ts';
import { detectFileType, fromBase64 } from '../utils/fileType.ts';
import { route } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';

const router = express.Router();
export default router;

router.post(
  '/ai/report-analyze',
  route(
    async (req, res) => {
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

      const patientId = getPatientId(req);
      const store = await loadForPatient(
        patientId,
        ['patientProfiles', ['medicalReports', 5]],
        ['timelineEvents'],
      );
      const profile = ensureProfile(store, patientId);
      const person = knownPerson(profile);
      const previous = store.medicalReports

        .slice(0, 5)
        .map(
          (r) =>
            `${r.reportDate} ${r.reportType}: ${r.extractedFacts
              .map((f) => `${f.testName}=${f.result} ${f.unit} (${f.status})`)
              .join(', ')}`,
        )
        .join('\n');

      const original = parsed.data.fileBase64 ? fromBase64(parsed.data.fileBase64) : undefined;
      const detected = original && detectFileType(original);
      if (original && !detected) {
        return res.status(415).json({ error: 'Please use a PDF, JPG, PNG or WebP file.' });
      }

      try {
        const result = await analyzeMedicalReportAI({
          language: parsed.data.language,
          reportType: parsed.data.reportType,
          textContent: parsed.data.textContent,
          fileBase64: parsed.data.fileBase64,
          mimeType: detected?.mimeType ?? parsed.data.mimeType,
          previousReportsSummary: previous,
          patientContext: `age ${person.age ?? 'not given'}, sex ${person.sex ?? 'not given'}, conditions: ${profile.existingConditions.join(', ') || 'none listed'}`,
          trustedInformation: asPromptText(
            panelsFor([parsed.data.reportType, parsed.data.textContent ?? '']).flatMap(toItems),
          ),
        });

        const upload =
          original && detected
            ? await tryStoreUpload(patientId, 'report', original, detected, parsed.data.fileName)
            : null;
        const report: MedicalReport = {
          id: makeId('rep'),
          patientId,
          uploadedAt: new Date().toISOString(),
          reportDate: result.reportDate || new Date().toISOString().slice(0, 10),
          reportType: result.reportType || parsed.data.reportType,
          title: result.title || `${parsed.data.reportType} Report`,
          labName: result.labName || 'Uploaded laboratory report',
          fileName: parsed.data.fileName,
          mimeType: detected?.mimeType ?? parsed.data.mimeType,
          sourceNote: 'Extracted via AI OCR — please verify values against the original printed report.',
          extractedFacts: result.extractedFacts,
          aiExplanation: result.aiExplanation,
          comparisonNote: result.comparisonNote,
          doctorQuestions: result.doctorQuestions,
          ...(upload ? { uploadId: upload.id } : {}),
          doctorReviewStatus: 'not_reviewed',
        };

        store.medicalReports.unshift(report);
        const abnormalCount = report.extractedFacts.filter(
          (f) => f.status === 'high' || f.status === 'low' || f.status === 'borderline',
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
        await store.save();

        res.status(201).json({ report });
      } catch (err) {
        handleAiError(res, err);
      }
    },
    { retry: false },
  ),
);

router.delete(
  '/reports/:id',
  route(async (req, res) => {
    res.json(await removeReport(getPatientId(req), req.params.id));
  }),
);

router.post(
  '/ai/doctor-summary',
  route(
    async (req, res) => {
      const schema = z.object({ language: z.enum(['en', 'gu', 'hi']).default('en') });
      const parsed = schema.safeParse(req.body);
      const patientId = getPatientId(req);
      const store = await loadForPatient(
        patientId,
        ['patientProfiles', ['symptomHistory', 10], ['medicalReports', 10], 'medicines', ['vitals', 300]],
        ['doctorSummaries', 'timelineEvents'],
      );
      const profile = ensureProfile(store, patientId);

      const person = knownPerson(profile);
      const symptoms = store.symptomHistory.slice(0, 10);
      const reports = store.medicalReports.slice(0, 10);
      const meds = store.medicines;
      const vitals = store.vitals

        .sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime())
        .slice(0, 25);

      try {
        const generated = await generateDoctorSummaryAI({
          language: parsed.success ? parsed.data.language : 'en',
          profileSummary: `Name: ${profile.fullName || 'Not entered'}, Age: ${person.age ?? 'Not entered'}, Sex: ${person.sex ?? 'Not entered'}, Blood Group: ${profile.bloodGroup || 'Unknown'}, District: ${profile.district}, Allergies: ${profile.allergies.join(', ') || 'None listed'}, Conditions: ${profile.existingConditions.join(', ') || 'None listed'}.`,
          symptomsSummary:
            symptoms
              .map((s) => `${s.createdAt.slice(0, 10)} (${[s.bodyLocation, s.severity].filter(Boolean).join(', ') || 'spoken'}): ${s.symptoms}`)
              .join('\n') || 'None recorded',
          reportsSummary:
            reports
              .map(
                (r) =>
                  `${r.reportDate} ${r.title}: ${r.extractedFacts
                    .map((f) => `${f.testName}=${f.result}${f.unit} [${f.status}]`)
                    .join(', ')}`,
              )
              .join('\n') || 'None uploaded',
          medicinesSummary:
            meds
              .map(
                (m) =>
                  `${m.name} ${m.strength} (${m.prescribedDose}, ${m.slots.join('/')}) [${m.active ? 'active' : 'past'}]`,
              )
              .join('\n') || 'None recorded',
          vitalsSummary:
            vitals
              .map(
                (v) =>
                  `${v.measuredAt.slice(0, 10)} ${v.type}=${v.value}${v.valueSecondary ? '/' + v.valueSecondary : ''} ${v.unit} (${v.source})`,
              )
              .join('\n') || 'None recorded',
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
        await store.save();
        res.status(201).json({ summary });
      } catch (err) {
        handleAiError(res, err);
      }
    },
    { retry: false },
  ),
);

router.patch(
  '/doctor-summary/:id/approve',
  route(async (req, res) => {
    res.json(await approveSummary(getPatientId(req), req.params.id));
  }),
);
