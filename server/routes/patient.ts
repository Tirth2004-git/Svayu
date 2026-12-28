import express from 'express';
import { getPatientId } from '../middleware/auth.ts';
import { listMyDoctors, grantDoctor, removeDoctor } from '../services/doctorAccess.ts';
import { erasePatientData } from '../services/erase.ts';
import { loadDashboard, updateProfile, pageOfRecords } from '../services/patient.ts';
import { route } from '../utils/http.ts';
import { updateProfileSchema, pageOfRecordsSchema, grantDoctorSchema } from '../validators/patient.ts';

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
    if (!parsed.success) return res.status(400).json({ error: 'Invalid profile fields.' });
    res.json(await updateProfile(getPatientId(req), parsed.data));
  }),
);

// Erase everything held about the patient, including their account (DPDP right to erasure)
router.delete(
  '/patient/data',
  route(async (req, res) => {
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

router.delete(
  '/patient/doctors/:doctorId',
  route(async (req, res) => {
    res.json(await removeDoctor(getPatientId(req), req.params.doctorId, req.account?.name || 'Patient'));
  }),
);
