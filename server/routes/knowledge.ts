import express from 'express';
import { z } from 'zod';
import { toSources } from '../knowledge/index.ts';
import { DISEASES, diseaseView, LAB_PANELS, MEDICINES, medicineView, panelsFor, toItems, viewOf } from '../knowledge/library/index.ts';
import { getPatientId } from '../middleware/auth.ts';
import { loadForPatient } from '../repositories/records.ts';
import { HttpError, route } from '../utils/http.ts';

const router = express.Router();
export default router;

const languageOf = (req: express.Request) => z.enum(['en', 'gu', 'hi']).catch('en').parse(req.query.language);

router.get(
  '/knowledge',
  route(async (req, res) => {
    const language = languageOf(req);
    const names = (list: Array<{ id: string; name: Record<string, string> }>) =>
      list.map((e) => ({ id: e.id, name: e.name[language] }));
    res.json({ diseases: names(DISEASES), medicines: names(MEDICINES), labTests: names(LAB_PANELS) });
  }),
);

router.get(
  '/knowledge/diseases/:id',
  route(async (req, res) => {
    const found = diseaseView(req.params.id, languageOf(req));
    if (!found) throw new HttpError(404, 'This topic is not in the health library.');
    res.json({ ...found.view, sources: toSources(found.items) });
  }),
);

router.get(
  '/knowledge/medicines/:id',
  route(async (req, res) => {
    const entry = MEDICINES.find((m) => m.id === req.params.id);
    if (!entry) throw new HttpError(404, 'This topic is not in the health library.');
    const { view, items } = medicineView(entry, languageOf(req));
    res.json({ ...view, sources: toSources(items) });
  }),
);

/** What the tests in one of the patient's own reports measure. */
router.get(
  '/reports/:id/knowledge',
  route(async (req, res) => {
    const store = await loadForPatient(getPatientId(req), [['medicalReports', { _id: req.params.id }]]);
    const report = store.medicalReports.find((r) => r.id === req.params.id);
    if (!report) throw new HttpError(404, 'Report not found.');
    const language = languageOf(req);
    const panels = panelsFor(report.extractedFacts.map((f) => f.testName));
    res.json({
      panels: panels.map((p) => ({
        ...viewOf(p, ['about', 'abnormal'], language),
        sources: toSources(toItems(p)),
      })),
    });
  }),
);
