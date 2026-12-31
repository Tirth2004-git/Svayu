import express from 'express';
import { SAMPLE_HOSPITAL_CSV } from '../csv.ts';
import { requireSuperAdmin } from '../middleware/auth.ts';
import { usageSummary } from '../gemini/usage.ts';
import { loadOverview, listDoctorAccounts, reviewDoctor } from '../services/admin.ts';
import {
  addHospital,
  type Admin,
  deleteAllHospitals,
  deleteHospital,
  exportHospitals,
  getHospital,
  importHospitals,
  previewHospitalImport,
  updateHospital,
  verifyHospital,
} from '../services/hospitals.ts';
import { HttpError, route } from '../utils/http.ts';
import {
  addHospitalSchema,
  aiUsageSchema,
  DELETE_ALL_PHRASE,
  deleteAllHospitalsSchema,
  hospitalIdSchema,
  importHospitalsSchema,
  reviewDoctorSchema,
  updateHospitalSchema,
  verifyHospitalSchema,
} from '../validators/admin.ts';

const router = express.Router();
export default router;
router.use('/admin', requireSuperAdmin);

/** The signed-in Super Admin, for the audit log. */
function adminOf(req: express.Request): Admin {
  return req.account!; // requireSuperAdmin has checked it
}

function hospitalId(req: express.Request): string {
  const parsed = hospitalIdSchema.safeParse(req.params.id);
  if (!parsed.success) throw new HttpError(400, 'This is not a valid hospital id.');
  return parsed.data;
}

// Admins see counts, public reference data and what admins did. Never symptoms, reports or readings.
router.get(
  '/admin/overview',
  route(async (_req, res) => {
    res.json(await loadOverview());
  }),
);

// Totals only: nothing about who asked, or what
router.get(
  '/admin/ai-usage',
  route(async (req, res) => {
    const parsed = aiUsageSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Please choose 1, 7, 30 or 90 days.' });
    res.json(await usageSummary(Number(parsed.data.days)));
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
    res.json(await verifyHospital(hospitalId(req), parsed.data, adminOf(req)));
  }),
);

router.post(
  '/admin/hospitals',
  route(async (req, res) => {
    const parsed = addHospitalSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please complete all hospital fields.' });
    res.status(201).json(await addHospital(parsed.data, adminOf(req)));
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
    res.status(201).json(await importHospitals(parsed.data, adminOf(req)));
  }),
);

// Shows what the import above would do, without saving anything
router.post(
  '/admin/hospitals/bulk-csv/preview',
  route(async (req, res) => {
    const parsed = importHospitalsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please upload a valid CSV file (up to 2 MB).' });
    }
    res.json(await previewHospitalImport(parsed.data));
  }),
);

// Before /admin/hospitals/:id, which would match it too
router.delete(
  '/admin/hospitals/delete-all',
  route(async (req, res) => {
    const parsed = deleteAllHospitalsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: `Type ${DELETE_ALL_PHRASE} to confirm. Nothing was deleted.` });
    }
    res.json(await deleteAllHospitals(parsed.data, adminOf(req)));
  }),
);

router.get(
  '/admin/hospitals/:id',
  route(async (req, res) => {
    res.json(await getHospital(hospitalId(req)));
  }),
);

router.put(
  '/admin/hospitals/:id',
  route(async (req, res) => {
    const id = hospitalId(req);
    const parsed = updateHospitalSchema.safeParse(req.body);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? 'form')] ??= issue.message;
      return res.status(400).json({ error: fields.form ?? 'Please check the marked fields.', fields });
    }
    res.json(await updateHospital(id, parsed.data, adminOf(req)));
  }),
);

router.delete(
  '/admin/hospitals/:id',
  route(async (req, res) => {
    res.json(await deleteHospital(hospitalId(req), adminOf(req)));
  }),
);
