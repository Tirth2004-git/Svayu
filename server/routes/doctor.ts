import express from 'express';
import { createAccessLink } from '../cloudinary/access.ts';
import { isCloudinaryConfigured } from '../cloudinary/config.ts';
import { findRecords, load, loadForPatient } from '../repositories/records.ts';
import { addAuditLog } from '../services/audit.ts';
import { recordVital, vitalProblem, vitalSchema } from '../services/vitals.ts';
import { allowedTo } from '../services/consents.ts';
import { refreshProfile } from '../services/patientDefaults.ts';
import type { DoctorPermissions, PatientProfile } from '../types.ts';
import { HttpError, route } from '../utils/http.ts';

const router = express.Router();
export default router;

const byNewest = (a: { measuredAt: string }, b: { measuredAt: string }) =>
  new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime();

/** The patient's profile, but only while they both named this doctor and allow doctor access. */
async function requireAccess(req: express.Request): Promise<{ profile: PatientProfile; allowed: DoctorPermissions }> {
  const { patientId } = req.params;
  const [[grant], [profile]] = await Promise.all([
    findRecords('doctorGrants', { patientId, doctorUserId: req.account!.userId }),
    findRecords('patientProfiles', { _id: patientId }),
  ]);
  if (!grant || !profile?.doctorAccessConsent) {
    if (profile) {
      const audit = await load({}, ['auditLogs']);
      addAuditLog(audit, 'doctor', req.account!.name, 'DOCTOR_ACCESS_REFUSED', patientId, 'No permission', {
        actorId: req.account!.userId,
        outcome: 'refused',
      });
      await audit.save();
    }
    throw new HttpError(403, 'This patient has not given you access to their record.');
  }
  return { profile: refreshProfile(profile), allowed: allowedTo(profile, grant) };
}

router.get(
  '/doctor/patients',
  route(async (req, res) => {
    const grants = await findRecords('doctorGrants', { doctorUserId: req.account!.userId });
    const profiles = await findRecords('patientProfiles', { _id: { $in: grants.map((g) => g.patientId) } });
    res.json({
      patients: grants.flatMap((g) => {
        const profile = profiles.find((p) => p.id === g.patientId);
        return profile?.doctorAccessConsent ? [{ id: profile.id, fullName: profile.fullName || 'Patient' }] : [];
      }),
    });
  }),
);

router.get(
  '/doctor/patients/:patientId',
  route(async (req, res) => {
    const { profile, allowed } = await requireAccess(req);
    const { patientId } = req.params;
    // Recorded before anything is shown, so there is no reading without a trace
    const audit = await loadForPatient(patientId, [], ['auditLogs']);
    addAuditLog(
      audit,
      'doctor',
      req.account!.name,
      'DOCTOR_READ',
      patientId,
      'Viewed consented patient vitals & summaries',
      { actorId: req.account!.userId },
    );
    await audit.save();

    const [vitals, reports, medicines, summaries, auditLogs] = await Promise.all([
      allowed.vitals ? findRecords('vitals', { patientId }, 2000) : [],
      allowed.reports ? findRecords('medicalReports', { patientId }, 200) : [],
      allowed.medicines ? findRecords('medicines', { patientId }) : [],
      allowed.summaries ? findRecords('doctorSummaries', { patientId, approvedByPatient: true }, 200) : [],
      // Only this doctor's own visits: which other doctors a patient sees is the patient's business
      findRecords(
        'auditLogs',
        { target: patientId, actorRole: 'doctor', actorId: req.account!.userId, outcome: { $ne: 'refused' } },
        20,
      ),
    ]);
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
      vitals: vitals.sort(byNewest),
      reports,
      reportsWithheld: !allowed.reports,
      allowed, // What is left out was not shared, which is not the same as there being nothing
      medicines,
      summaries,
      auditLogs,
    });
  }),
);

router.post(
  '/doctor/patients/:patientId/vitals',
  route(async (req, res) => {
    const { allowed } = await requireAccess(req);
    if (!allowed.vitals) throw new HttpError(403, 'This patient is not sharing vitals.');
    const parsed = vitalSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: vitalProblem(parsed.error) });
    const { patientId } = req.params;
    const store = await loadForPatient(patientId, ['patientProfiles'], ['vitals', 'timelineEvents', 'auditLogs']);
    const { vital, autoBmi } = recordVital(
      store,
      patientId,
      { ...parsed.data, source: 'doctor_entered' },
      req.account!.name,
    );
    await store.save();
    res.status(201).json({ vital, autoBmi });
  }),
);

/** Opens the original file of a report the patient shares, for a few minutes. */
router.get(
  '/doctor/patients/:patientId/reports/:reportId/file',
  route(async (req, res) => {
    const { allowed } = await requireAccess(req);
    if (!allowed.reports) throw new HttpError(403, 'This patient is not sharing reports.');
    if (!isCloudinaryConfigured()) throw new HttpError(503, 'File storage is not set up on the server yet.');
    const { patientId } = req.params;
    const [report] = await findRecords('medicalReports', { _id: req.params.reportId, patientId });
    const [upload] = report?.uploadId
      ? await findRecords('uploads', { _id: report.uploadId, patientId, kind: 'report' })
      : [];
    if (!upload) return res.status(404).json({ error: 'File not found.' });
    const audit = await loadForPatient(patientId, [], ['auditLogs']);
    addAuditLog(audit, 'doctor', req.account!.name, 'DOCTOR_FILE_OPEN', patientId, 'Opened an original report file', {
      actorId: req.account!.userId,
    });
    await audit.save();
    res.json({ ...createAccessLink(upload), fileName: upload.fileName, mimeType: upload.mimeType });
  }),
);

/** Marks a shared report as reviewed. */
router.patch(
  '/doctor/patients/:patientId/reports/:reportId/review',
  route(async (req, res) => {
    const { allowed } = await requireAccess(req);
    if (!allowed.reports) throw new HttpError(403, 'This patient is not sharing reports.');
    const { patientId, reportId } = req.params;
    const store = await loadForPatient(patientId, [['medicalReports', { _id: reportId }]], ['auditLogs']);
    const [report] = store.medicalReports;
    if (!report) return res.status(404).json({ error: 'Report not found.' });
    report.doctorReviewStatus = 'reviewed';
    addAuditLog(store, 'doctor', req.account!.name, 'REPORT_REVIEWED', patientId, 'Reviewed a shared report', {
      actorId: req.account!.userId,
    });
    await store.save();
    res.json({ report });
  }),
);

/** Marks an approved summary as reviewed. */
router.patch(
  '/doctor/patients/:patientId/summaries/:summaryId/review',
  route(async (req, res) => {
    const { allowed } = await requireAccess(req);
    if (!allowed.summaries) throw new HttpError(403, 'This patient is not sharing summaries.');
    const { patientId, summaryId } = req.params;
    const store = await loadForPatient(
      patientId,
      [['doctorSummaries', { _id: summaryId, approvedByPatient: true }]],
      ['auditLogs'],
    );
    const [summary] = store.doctorSummaries;
    if (!summary) return res.status(404).json({ error: 'Summary not found.' });
    summary.reviewedByDoctorId = req.account!.userId;
    summary.reviewedAt = new Date().toISOString();
    addAuditLog(
      store,
      'doctor',
      req.account!.name,
      'SUMMARY_REVIEWED',
      patientId,
      'Reviewed an approved visit summary',
      { actorId: req.account!.userId },
    );
    await store.save();
    res.json({ summary });
  }),
);
