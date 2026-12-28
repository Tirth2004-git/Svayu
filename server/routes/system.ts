import express from 'express';
import { isDatabaseReady } from '../database/connection.ts';
import { GUJARAT_DISTRICTS } from '../seedData.ts';
import { route } from '../utils/http.ts';

const router = express.Router();
export default router;

/** For the hosting platform: 503 means this server cannot reach its database. */
router.get(
  '/health',
  route(async (_req, res) => {
    const ok = await isDatabaseReady();
    res.status(ok ? 200 : 503).json({ ok, app: 'Svayu', database: ok ? 'up' : 'down' });
  }),
);

router.get('/meta/districts', (_req, res) => {
  res.json({ districts: GUJARAT_DISTRICTS });
});
