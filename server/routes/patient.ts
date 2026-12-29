import express from 'express';
import { createAccessLink } from '../cloudinary/access.ts';
import { isCloudinaryConfigured } from '../cloudinary/config.ts';
import { getPatientId } from '../middleware/auth.ts';
import { identityLimit } from '../middleware/limits.ts';
import { findRecords, loadForPatient } from '../repositories/records.ts';
import { confirmIdentity } from '../services/account.ts';
import { changeDoctor, listMyDoctors, grantDoctor, removeDoctor } from '../services/doctorAccess.ts';
import { erasePatientData } from '../services/erase.ts';
import { loadDashboard, updateProfile, pageOfRecords, privacyHistory } from '../services/patient.ts';
import { HttpError, route } from '../utils/http.ts';
import { eraseSchema } from '../validators/account.ts';
import { feedbackSchema } from '../validators/assistant.ts';
import { updateProfileSchema, pageOfRecordsSchema, grantDoctorSchema, doctorPermissionsSchema } from '../validators/patient.ts';

const router = express.Router();
export default router;

router.get(
  '/patient/dashboard',
  route(async (req, res) => {
    res.json(await loadDashboard(getPatientId(req)));
  }),
);

router.put(
  '/patient/profile',
  route(async (req, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      const explained = issue.code === 'custom' || issue.path[0] === 'bloodGroup';
      return res
        .status(400)
        .json({ error: explained ? issue.message : 'Invalid profile fields.', field: String(issue.path[0] ?? '') });
    }
    res.json(await updateProfile(getPatientId(req), parsed.data));
  }),
);

/** Whether an answer of the AI assistant was helpful. `null` takes the opinion back. */
router.put(
  '/patient/symptoms/:id/feedback',
  route(async (req, res) => {
    const parsed = feedbackSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please choose helpful or not helpful.' });
    const store = await loadForPatient(getPatientId(req), [['symptomHistory', { _id: req.params.id }]]);
    const record = store.symptomHistory.find((s) => s.id === req.params.id);
    if (!record) throw new HttpError(404, 'This answer was not found.');
    if (parsed.data.helpful === null) delete record.helpful;
    else record.helpful = parsed.data.helpful;
    await store.save();
    res.json({ helpful: parsed.data.helpful });
  }),
);

/** The profile photo itself, since the page may only show pictures from this site. */
router.get(
  '/patient/photo',
  route(async (req, res) => {
    const patientId = getPatientId(req);
    const [profile] = await findRecords('patientProfiles', { _id: patientId });
    const [upload] = profile?.photoUploadId
      ? await findRecords('uploads', { _id: profile.photoUploadId, patientId, kind: 'profile' })
      : [];
    if (!upload) return res.status(404).json({ error: 'No photo.' });
    if (!isCloudinaryConfigured()) throw new HttpError(503, 'File storage is not set up on the server yet.');
    const file = await fetch(createAccessLink(upload).url, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!file?.ok) throw new HttpError(502, 'The photo could not be loaded.');
    res.type(upload.mimeType).send(Buffer.from(await file.arrayBuffer()));
  }),
);

// Erase everything held about the patient, including their account (DPDP right to erasure)
router.delete(
  '/patient/data',
  identityLimit,
  route(async (req, res) => {
    const parsed = eraseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter your password and type DELETE to confirm.' });
    }
    await confirmIdentity(getPatientId(req), parsed.data);
    await erasePatientData(getPatientId(req));
    res.json({ ok: true, accountDeleted: true });
  }),
);

/** The patient's whole history of one kind, newest first, a page at a time. */
router.get(
  '/patient/records/:kind',
  route(async (req, res) => {
    const parsed = pageOfRecordsSchema.safeParse({ kind: req.params.kind, page: req.query.page, limit: req.query.limit });
    if (!parsed.success) return res.status(400).json({ error: 'Invalid page.' });
    res.json(await pageOfRecords(getPatientId(req), parsed.data));
  }),
);

router.get(
  '/patient/privacy-history',
  route(async (req, res) => {
    res.json(await privacyHistory(getPatientId(req)));
  }),
);

// ---------- Doctors this patient lets in ----------
router.get(
  '/patient/doctors',
  route(async (req, res) => {
    res.json(await listMyDoctors(getPatientId(req)));
  }),
);

router.post(
  '/patient/doctors',
  route(async (req, res) => {
    const parsed = grantDoctorSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter the email your doctor uses in Svayu.' });
    res.status(201).json(await grantDoctor(getPatientId(req), parsed.data, req.account?.name || 'Patient'));
  }),
);

/** Changes what one doctor may see. */
router.patch(
  '/patient/doctors/:doctorId',
  route(async (req, res) => {
    const parsed = doctorPermissionsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please choose what this doctor may see.' });
    res.json(await changeDoctor(getPatientId(req), req.params.doctorId, parsed.data));
  }),
);

router.delete(
  '/patient/doctors/:doctorId',
  route(async (req, res) => {
    res.json(await removeDoctor(getPatientId(req), req.params.doctorId, req.account?.name || 'Patient'));
  }),
);
