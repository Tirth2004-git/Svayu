/** The signed-in patient's own account: password, devices, two-step sign-in and copies of their data. */
import express from 'express';
import { closeStreamsOfUser } from '../family.ts';
import { getPatientId } from '../middleware/auth.ts';
import { emailCodeLimit, exportLimit, identityLimit } from '../middleware/limits.ts';
import { changePassword, endAllSessions, finishTwoFactor, startTwoFactor, stopTwoFactor, twoFactorStatus } from '../services/account.ts';
import { confirmEmail, emailStatus, sendEmailCode } from '../services/emailVerification.ts';
import { exportEverything, exportReports, exportVitals } from '../services/exports.ts';
import { deviceName, endSessionById, isRemembered, listSessions } from '../services/sessions.ts';
import { route } from '../utils/http.ts';
import { clearSessionCookie, setSessionCookie } from '../utils/sessionCookies.ts';
import { changePasswordSchema, confirmIdentitySchema, sixDigitCodeSchema } from '../validators/account.ts';

const router = express.Router();
export default router;

router.post(
  '/account/password',
  identityLimit,
  route(async (req, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      const aboutNew = issue.path[0] === 'newPassword' && req.body?.newPassword;
      return res.status(400).json({ error: aboutNew ? issue.message : 'Please enter your current and new password.' });
    }
    const patientId = getPatientId(req);
    const device = { name: deviceName(req.headers['user-agent']), remember: await isRemembered(req.token!) };
    const { session, token } = await changePassword(patientId, parsed.data, device);
    closeStreamsOfUser(patientId);
    setSessionCookie(res, session);
    res.json({ token });
  }),
);

// ---------- Email address ----------
router.get(
  '/account/email',
  route(async (req, res) => res.json(await emailStatus(getPatientId(req)))),
);
router.post(
  '/account/email/send-code',
  emailCodeLimit,
  route(async (req, res) => res.json(await sendEmailCode(getPatientId(req)))),
);
router.post(
  '/account/email/confirm',
  identityLimit,
  route(async (req, res) => {
    const parsed = sixDigitCodeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter the 6-digit code.' });
    res.json(await confirmEmail(getPatientId(req), parsed.data.code));
  }),
);

// ---------- Devices ----------
router.get(
  '/account/sessions',
  route(async (req, res) => {
    res.json({ sessions: await listSessions(getPatientId(req), req.token!) });
  }),
);
router.delete(
  '/account/sessions/:id',
  route(async (req, res) => {
    const patientId = getPatientId(req);
    if (!(await endSessionById(patientId, req.params.id))) return res.status(404).json({ error: 'That device is already signed out.' });
    closeStreamsOfUser(patientId, req.params.id);
    res.json({ ok: true });
  }),
);
router.post(
  '/account/sessions/end-all',
  route(async (req, res) => {
    const patientId = getPatientId(req);
    await endAllSessions(patientId);
    closeStreamsOfUser(patientId);
    clearSessionCookie(res, 'patient');
    res.json({ ok: true });
  }),
);

// ---------- Two-step sign-in ----------
const PASSWORD_NEEDED = { error: 'Please enter your password.' };
router.get(
  '/account/two-factor',
  route(async (req, res) => res.json(await twoFactorStatus(getPatientId(req)))),
);
router.post(
  '/account/two-factor/start',
  identityLimit,
  route(async (req, res) => {
    const parsed = confirmIdentitySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json(PASSWORD_NEEDED);
    res.json(await startTwoFactor(getPatientId(req), parsed.data));
  }),
);
router.post(
  '/account/two-factor/confirm',
  identityLimit,
  route(async (req, res) => {
    const parsed = sixDigitCodeSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter the 6-digit code.' });
    res.json(await finishTwoFactor(getPatientId(req), parsed.data.code));
  }),
);
router.post(
  '/account/two-factor/disable',
  identityLimit,
  route(async (req, res) => {
    const parsed = confirmIdentitySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json(PASSWORD_NEEDED);
    res.json(await stopTwoFactor(getPatientId(req), parsed.data));
  }),
);

// ---------- Copies of the data ----------
router.get(
  '/account/export/all',
  exportLimit,
  route(async (req, res) => {
    const data = await exportEverything(getPatientId(req));
    res.attachment('svayu-health-data.json').type('json').send(JSON.stringify(data, null, 2));
  }),
);
for (const [name, build] of [['reports', exportReports], ['vitals', exportVitals]] as const) {
  router.get(
    `/account/export/${name}`,
    exportLimit,
    route(async (req, res) => {
      const csv = await build(getPatientId(req));
      res.attachment(`svayu-${name}.csv`).type('text/csv').send(csv);
    }),
  );
}
