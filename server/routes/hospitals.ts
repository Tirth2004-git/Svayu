import express from 'express';
import { searchHospitals } from '../services/hospitals.ts';
import { route } from '../utils/http.ts';
import { searchHospitalsSchema } from '../validators/hospitals.ts';

const router = express.Router();
export default router;

router.get(
  '/hospitals',
  route(async (req, res) => {
    const parsed = searchHospitalsSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid hospital search.' });
    res.json(await searchHospitals(parsed.data));
  }),
);
