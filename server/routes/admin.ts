import express from 'express';
import { SAMPLE_HOSPITAL_CSV } from '../csv.ts';
import { loadOverview, listDoctorAccounts, reviewDoctor } from '../services/admin.ts';
import { exportHospitals, verifyHospital, addHospital, importHospitals } from '../services/hospitals.ts';
import { route } from '../utils/http.ts';
import { reviewDoctorSchema, verifyHospitalSchema, addHospitalSchema, importHospitalsSchema } from '../validators/admin.ts';

const router = express.Router();
export default router;

// Admins see counts, public reference data and what admins did. Never symptoms, reports or readings.
router.get(
  '/admin/overview',
  route(async (_req, res) => {
    res.json(await loadOverview());
  }),
);

// Doctor accounts: admins approve identities only; patients decide who sees their records
router.get(
  '/admin/doctors',
  route(async (_req, res) => {
    res.json(await listDoctorAccounts());
  }),
);

router.patch(
  '/admin/doctors/:id',
  route(async (req, res) => {
    const parsed = reviewDoctorSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });
    res.json(await reviewDoctor(req.params.id, parsed.data));
  }),
);

router.patch(
  '/admin/hospitals/:id/verify',
  route(async (req, res) => {
    const parsed = verifyHospitalSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });
    res.json(await verifyHospital(req.params.id, parsed.data));
  }),
);

router.post(
  '/admin/hospitals',
  route(async (req, res) => {
    const parsed = addHospitalSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please complete all hospital fields.' });
    res.status(201).json(await addHospital(parsed.data));
  }),
);

router.get(
  '/admin/hospitals/sample-csv',
  route(async (_req, res) => {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="svayu-hospitals-sample.csv"');
    res.send(SAMPLE_HOSPITAL_CSV);
  }),
);

router.get(
  '/admin/hospitals/export-csv',
  route(async (_req, res) => {
    const csv = await exportHospitals();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="svayu-hospitals.csv"');
    res.send(csv);
  }),
);

router.post(
  '/admin/hospitals/bulk-csv',
  route(async (req, res) => {
    const parsed = importHospitalsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please upload a valid CSV file (up to 2 MB).' });
    }
    res.status(201).json(await importHospitals(parsed.data));
  }),
);
