import express from 'express';
import { aboutLocations, findPin, findPostOffices, listCountries, listDistricts, listPlaces, listStates, listTalukas } from '../locations/index.ts';
import { route } from '../utils/http.ts';

const router = express.Router();
export default router;

router.get('/locations/countries', (_req, res) => {
  res.json({ countries: listCountries() });
});
router.get(
  '/locations/states',
  route(async (_req, res) => res.json({ states: await listStates(), ...(await aboutLocations()) })),
);
router.get(
  '/locations/states/:state/districts',
  route(async (req, res) => res.json({ districts: await listDistricts(req.params.state) })),
);
router.get(
  '/locations/states/:state/districts/:district/talukas',
  route(async (req, res) => res.json({ talukas: await listTalukas(req.params.state, req.params.district) })),
);
router.get(
  '/locations/states/:state/districts/:district/talukas/:taluka/places',
  route(async (req, res) => {
    const { state, district, taluka } = req.params;
    res.json({ places: await listPlaces(state, district, taluka) });
  }),
);
/** An unknown PIN code gives empty lists, not an error. */
router.get(
  '/locations/pincodes/:pin',
  route(async (req, res) => {
    if (!/^[1-9]\d{5}$/.test(req.params.pin)) return res.status(400).json({ error: 'A PIN code has 6 digits.' });
    const { pin } = req.params;
    const [postOffices, matches] = await Promise.all([findPostOffices(pin), findPin(pin)]);
    res.set('Cache-Control', 'private, max-age=86400').json({ postOffices, matches });
  }),
);
