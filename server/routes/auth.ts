import express from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { closeStreamsOfSession } from '../family.ts';
import {
  loginAccountLimit,
  loginAddressLimit,
  otpLimit,
  refreshLimit,
  registerEmailLimit,
  registerLimit,
  resetAccountLimit,
  resetAddressLimit,
} from '../middleware/limits.ts';
import {
  checkRecoveryAvailable,
  publicUser,
  registerAccount,
  resetPassword,
  sendResetLink,
  signIn,
} from '../services/accounts.ts';
import { sessionIdOf, verifyToken } from '../services/auth.ts';
import { findRecords } from '../repositories/records.ts';
import { type Access, refreshAccess } from '../services/refresh.ts';
import { audienceOf } from '../services/roles.ts';
import { AUDIENCES, type Audience } from '../services/sessionPolicy.ts';
import { finishRegistration, resendRegistrationCode, startRegistration } from '../services/registration.ts';
import { deviceOf, endRefreshSession, endSession, type OpenedSession, sessionEnded } from '../services/sessions.ts';
import { emailRequired } from '../utils/email.ts';
import { route } from '../utils/http.ts';
import { errorFields, logger } from '../utils/logger.ts';
import { clearSessionCookie, readSessionCookie, setSessionCookie, startSession } from '../utils/sessionCookies.ts';
import {
  finishRegistrationSchema,
  forgotPasswordSchema,
  registerAccountSchema,
  resendRegistrationSchema,
  resetPasswordSchema,
  signInSchema,
} from '../validators/auth.ts';

const router = express.Router();
export default router;

/**
 * Puts the refresh token into its cookie, and everything else into the answer. A browser has one account at a time,
 * so an account of another kind is signed out. A family member's sign-in is separate and stays.
 */
async function sendSignedIn(req: Request, res: Response, { session, ...answer }: { session: OpenedSession }, status = 200) {
  for (const audience of AUDIENCES) {
    const cookie = audience !== session.audience && audience !== 'family' && readSessionCookie(req, audience);
    if (!cookie) continue;
    const ended = await endRefreshSession(cookie);
    if (ended) closeStreamsOfSession(ended.id);
    clearSessionCookie(res, audience);
  }
  await startSession(req, res, session);
  res.status(status).json(answer);
}

/** What is wrong with a new password, or a general message when something else is. */
const passwordProblem = (error: { issues: Array<{ path: PropertyKey[]; message: string }> }, other: string) => {
  const [issue] = error.issues;
  return error.issues.length === 1 && issue.path[0] === 'password' ? issue.message : other;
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
    await sendSignedIn(req, res, await registerAccount(parsed.data, deviceOf(req)), 201);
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
    await sendSignedIn(req, res, await finishRegistration(parsed.data, deviceOf(req)), 201);
  }),
);

router.post(
  '/auth/login',
  loginAddressLimit,
  loginAccountLimit,
  route(async (req, res) => {
    const parsed = signInSchema.safeParse(req.body);
    if (!parsed.success) {
      const nothing = !req.body?.email && !req.body?.password;
      return res.status(400).json({ error: nothing ? 'Email and password are required.' : parsed.error.issues[0].message });
    }
    const result = await signIn(parsed.data, deviceOf(req));
    if ('twoFactorRequired' in result) return res.json(result);
    await sendSignedIn(req, res, result);
  }),
);

const kindOfSession = z.enum(['patient', 'doctor', 'admin', 'family']);
const refreshSchema = z.object({ as: kindOfSession.optional() });
const logoutSchema = z.object({ as: z.enum([...kindOfSession.options, 'all']).optional() });

// The page asks this when it opens, and when its access token has expired. Without "as", for every kind of sign-in
router.post(
  '/auth/refresh',
  refreshLimit,
  route(async (req, res) => {
    const parsed = refreshSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Unknown kind of session.' });
    const { as } = parsed.data;
    const sessions: Partial<Record<Audience, Access>> = {};
    for (const audience of as ? [as] : AUDIENCES) {
      const cookie = readSessionCookie(req, audience);
      if (!cookie) continue;
      const refreshed = await refreshAccess(audience, cookie);
      if (refreshed) {
        setSessionCookie(res, refreshed.session);
        sessions[audience] = refreshed.access;
      } else clearSessionCookie(res, audience);
    }
    if (as && !sessions[as]) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    res.json({ sessions });
  }),
);

router.get(
  '/auth/me',
  route(async (req, res) => {
    const { userId, role, doctorApproved } = req.account!;
    const [user] = await findRecords('users', { _id: userId });
    if (!user) return res.status(401).json({ error: 'Please sign in to continue.' });
    res.json({ user: publicUser(user), permissions: { area: audienceOf(role), ...(role === 'doctor' ? { approved: doctorApproved } : {}) } });
  }),
);

router.post(
  '/auth/logout',
  route(async (req, res) => {
    const parsed = logoutSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Unknown kind of session.' });
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = verifyToken(token);
    const as = parsed.data.as ?? ((claims && audienceOf(claims.role)) || 'patient');

    let hadCookie = false;
    for (const audience of as === 'all' ? AUDIENCES : [as]) {
      const cookie = readSessionCookie(req, audience);
      if (!cookie) continue;
      hadCookie = true;
      const ended = await endRefreshSession(cookie);
      if (ended) closeStreamsOfSession(ended.id);
      clearSessionCookie(res, audience);
    }
    const sessionId = sessionIdOf(token);
    const open = (claims !== null || sessionId !== undefined) && !(await sessionEnded(token));
    if (open) {
      await endSession(token, claims?.exp ?? Date.now());
      if (sessionId) closeStreamsOfSession(sessionId);
    }
    if (!hadCookie && !open) return res.status(401).json({ error: 'Please sign in to continue.' });
    res.json({ ok: true });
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
