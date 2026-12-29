import express from 'express';
import type { Request } from 'express';
import { closeStreamsOfSession } from '../family.ts';
import {
  adminLimit,
  adminTotalLimit,
  loginAccountLimit,
  loginAddressLimit,
  otpLimit,
  registerEmailLimit,
  registerLimit,
  resetAccountLimit,
  resetAddressLimit,
} from '../middleware/limits.ts';
import {
  checkRecoveryAvailable,
  registerAccount,
  resetPassword,
  sendResetLink,
  signIn,
} from '../services/accounts.ts';
import { adminStatus, claimAdmin, signInAdmin, signInTestAdmin } from '../services/adminAuth.ts';
import { verifyToken } from '../services/auth.ts';
import { finishRegistration, resendRegistrationCode, startRegistration } from '../services/registration.ts';
import { deviceName, endSession } from '../services/sessions.ts';
import { isTestAdminEmail, testAdminAvailable } from '../services/testAdmin.ts';
import { emailRequired } from '../utils/email.ts';
import { route } from '../utils/http.ts';
import { errorFields, logger } from '../utils/logger.ts';
import {
  claimAdminSchema,
  finishRegistrationSchema,
  forgotPasswordSchema,
  registerAccountSchema,
  resendRegistrationSchema,
  resetPasswordSchema,
  signInAdminSchema,
  signInSchema,
} from '../validators/auth.ts';

const router = express.Router();
export default router;

/** What is wrong with a new password, or a general message when something else is. */
const passwordProblem = (error: { issues: Array<{ path: PropertyKey[]; message: string }> }, other: string) => {
  const [issue] = error.issues;
  return error.issues.length === 1 && ['password', 'passcode'].includes(String(issue.path[0])) ? issue.message : other;
};

router.post(
  '/auth/register',
  registerLimit,
  registerEmailLimit,
  route(async (req, res) => {
    const parsed = registerAccountSchema.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({
        error: passwordProblem(parsed.error, 'Please provide valid name, email, and password (10+ characters).'),
      });
    // No account exists, and nobody is signed in, until the code from the email was entered
    if (emailRequired()) return res.status(202).json(await startRegistration(parsed.data));
    res.status(201).json(await registerAccount(parsed.data, deviceName(req.headers['user-agent'])));
  }),
);

router.post(
  '/auth/register/resend',
  registerLimit,
  registerEmailLimit,
  route(async (req, res) => {
    const parsed = resendRegistrationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please start your registration again.' });
    res.json(await resendRegistrationCode(parsed.data));
  }),
);

router.post(
  '/auth/register/verify',
  otpLimit,
  route(async (req, res) => {
    const parsed = finishRegistrationSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter the 6-digit code.' });
    res.status(201).json(await finishRegistration(parsed.data, deviceName(req.headers['user-agent'])));
  }),
);

router.post(
  '/auth/login',
  loginAddressLimit,
  loginAccountLimit,
  route(async (req, res) => {
    const parsed = signInSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Email and password are required.' });
    const { email, password } = parsed.data;
    if (testAdminAvailable(req) && isTestAdminEmail(email)) return res.json(await signInTestAdmin(email, password));
    res.json(await signIn(parsed.data, deviceName(req.headers['user-agent'])));
  }),
);

async function signOut(req: Request) {
  const token = req.token!;
  await endSession(token, verifyToken(token)?.exp ?? Date.now());
  closeStreamsOfSession(token);
  return { ok: true };
}

router.post(
  '/auth/logout',
  route(async (req, res) => {
    res.json(await signOut(req));
  }),
);

router.post(
  '/auth/forgot-password',
  resetAddressLimit,
  resetAccountLimit,
  route(async (req, res) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please enter your email address.' });
    await checkRecoveryAvailable();
    res.json({ ok: true, message: 'If this email has an account, a link to choose a new password is on its way.' });
    await sendResetLink(parsed.data.email).catch((err) => logger.error('reset_link_failed', errorFields(err)));
  }),
);

router.post(
  '/auth/reset-password',
  resetAddressLimit,
  route(async (req, res) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: passwordProblem(parsed.error, 'This link is not complete.') });
    }
    res.json(await resetPassword(parsed.data));
  }),
);

// ---------- Admin ----------
router.post(
  '/admin/logout',
  route(async (req, res) => {
    res.json(await signOut(req));
  }),
);

router.get(
  '/admin/status',
  route(async (req, res) => {
    res.json({ ...(await adminStatus()), emailLogin: testAdminAvailable(req) });
  }),
);

router.post(
  '/admin/claim',
  adminLimit,
  route(async (req, res) => {
    const parsed = claimAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: passwordProblem(parsed.error, 'Passcode must be at least 10 characters.') });
    }
    res.json(await claimAdmin(parsed.data));
  }),
);

router.post(
  '/admin/login',
  adminLimit,
  adminTotalLimit,
  route(async (req, res) => {
    const parsed = signInAdminSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Passcode is required.' });
    res.json(await signInAdmin(parsed.data));
  }),
);
