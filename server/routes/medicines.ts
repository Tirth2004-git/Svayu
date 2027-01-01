import express from 'express';
import { z } from 'zod';
import { analyzeMedicineInfoAI, extractPrescriptionAI } from '../ai.ts';
import { asPromptText, findKnowledge, toSources } from '../knowledge/index.ts';
import { medicineNamed, medicineView } from '../knowledge/library/index.ts';
import { getPatientId } from '../middleware/auth.ts';
import { findRecords, loadForPatient } from '../repositories/records.ts';
import { handleAiError } from '../services/aiErrors.ts';
import { matchesAllergy } from '../services/aiSafety.ts';
import { recordDose } from '../services/doses.ts';
import { createMedicine, updateMedicine, changeMedicineState, removeMedicine } from '../services/medicines.ts';
import { ensureProfile } from '../services/patientDefaults.ts';
import { listPrescriptions, confirmPrescription, removePrescription } from '../services/prescriptions.ts';
import { tryStoreUpload } from '../services/uploads.ts';
import type { MedicineReference, PrescriptionRecord } from '../types.ts';
import { detectFileType, fromBase64 } from '../utils/fileType.ts';
import { route } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { createMedicineSchema, updateMedicineSchema, changeMedicineStateSchema, recordDoseSchema } from '../validators/medicines.ts';

const router = express.Router();
export default router;

let referenceCache: { medicines: MedicineReference[]; loadedAt: number } | null = null;
const REFERENCE_CACHE_MS = 5 * 60_000;

async function medicineReferences() {
  if (!referenceCache || Date.now() - referenceCache.loadedAt > REFERENCE_CACHE_MS) {
    referenceCache = { medicines: await findRecords('medicineReference', {}), loadedAt: Date.now() };
  }
  return referenceCache.medicines;
}

router.get(
  '/medicines/reference',
  route(async (req, res) => {
    const q = String(req.query.q || '')
      .toLowerCase()
      .trim();
    const system = String(req.query.system || 'all');
    const items = (await medicineReferences()).filter((m) => {
      const matchSys = system === 'all' || m.system === system;
      const matchQ =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.drugClass.toLowerCase().includes(q);
      return matchSys && matchQ;
    });
    res.json({ medicines: items });
  }),
);

router.post(
  '/ai/prescription-scan',
  route(
    async (req, res) => {
      const schema = z.object({
        imageBase64: z.string().min(10).max(10_000_000),
        mimeType: z.string().default('image/jpeg'),
        language: z.enum(['en', 'gu', 'hi']).default('en'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Please upload a valid prescription image.' });
      const original = fromBase64(parsed.data.imageBase64);
      const detected = detectFileType(original);
      if (!detected) return res.status(415).json({ error: 'Please use a PDF, JPG, PNG or WebP file.' });
      try {
        const extracted = await extractPrescriptionAI({ ...parsed.data, mimeType: detected.mimeType });
        if (extracted.medicines.length === 0) return res.json(extracted);

        const patientId = getPatientId(req);
        const upload = await tryStoreUpload(patientId, 'prescription', original, detected, 'prescription');
        const prescription: PrescriptionRecord = {
          id: makeId('rx'),
          patientId,
          createdAt: new Date().toISOString(),
          doctorName: extracted.doctorName,
          medicines: extracted.medicines,
          ...(upload ? { uploadId: upload.id } : {}),
          verificationStatus: 'unverified',
        };
        const store = await loadForPatient(patientId, [], ['prescriptions']);
        store.prescriptions.unshift(prescription);
        await store.save();
        res.json({ ...extracted, prescriptionId: prescription.id });
      } catch (err) {
        handleAiError(res, err);
      }
    },
    { retry: false },
  ),
);

router.post(
  '/ai/medicine-info',
  route(
    async (req, res) => {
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
      const patientId = getPatientId(req);
      const store = await loadForPatient(patientId, ['patientProfiles', 'medicines']);
      const profile = ensureProfile(store, patientId);
      try {
        const info = await analyzeMedicineInfoAI({
          ...parsed.data,
          allergies: profile.allergies,
          existingConditions: profile.existingConditions,
          currentMedications: store.medicines.filter((m) => m.active).map((m) => m.name),
          trustedInformation: asPromptText(await findKnowledge(parsed.data.query ?? '', parsed.data.language)),
        });
        const entry = medicineNamed(info.name, info.genericName);
        const checked = entry && medicineView(entry, parsed.data.language);
        res.json({
          ...info,
          allergyWarning: matchesAllergy([info.name, info.genericName], profile.allergies),
          checked: checked?.view ?? null,
          sources: checked ? toSources(checked.items) : [],
        });
      } catch (err) {
        handleAiError(res, err);
      }
    },
    { retry: false },
  ),
);

router.post(
  '/medicines',
  route(async (req, res) => {
    const parsed = createMedicineSchema.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: 'Please enter valid medicine details and reminder times.' });
    res.status(201).json(await createMedicine(getPatientId(req), parsed.data));
  }),
);

router.put(
  '/medicines/:id',
  route(async (req, res) => {
    const parsed = updateMedicineSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid medicine update fields.' });
    res.json(await updateMedicine(getPatientId(req), req.params.id, parsed.data));
  }),
);

router.patch(
  '/medicines/:id',
  route(async (req, res) => {
    const parsed = changeMedicineStateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid update.' });
    res.json(await changeMedicineState(getPatientId(req), req.params.id, parsed.data));
  }),
);

router.delete(
  '/medicines/:id',
  route(async (req, res) => {
    res.json(await removeMedicine(getPatientId(req), req.params.id));
  }),
);

router.post(
  '/medicines/log',
  route(async (req, res) => {
    const parsed = recordDoseSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid medication log.' });
    res.status(201).json(await recordDose(getPatientId(req), parsed.data));
  }),
);

// ---------- Saved prescriptions ----------
router.get(
  '/prescriptions',
  route(async (req, res) => {
    res.json(await listPrescriptions(getPatientId(req)));
  }),
);

/** The patient has compared what was read with the paper prescription. */
router.patch(
  '/prescriptions/:id/confirm',
  route(async (req, res) => {
    res.json(await confirmPrescription(getPatientId(req), req.params.id));
  }),
);

router.delete(
  '/prescriptions/:id',
  route(async (req, res) => {
    res.json(await removePrescription(getPatientId(req), req.params.id));
  }),
);
