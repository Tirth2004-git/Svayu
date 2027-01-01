import type { Request, RequestHandler } from 'express';
import { accountOf } from '../services/accounts.ts';
import type { UserRole } from '../types.ts';
import { route } from '../utils/http.ts';
import { setCurrentUserId } from '../utils/requestContext.ts';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      account?: { userId: string; role: UserRole; name: string; doctorApproved?: boolean };
      /** The session token the caller signed in with. */
      token?: string;
    }
  }
}

// Every /api route is refused unless it is listed here or the caller has a valid session.
export const PUBLIC_API_ROUTES = new Set([
  'GET /health',
  'GET /meta/districts',
  'GET /hospitals',
  'POST /auth/register',
  'POST /auth/register/resend',
  'POST /auth/register/verify',
  'POST /auth/login',
  'POST /auth/forgot-password',
  'POST /auth/reset-password',
  // These two check the session's own cookie. Signing out must also work once the access token has expired
  'POST /auth/refresh',
  'POST /auth/logout',
  // Called by the service worker with no app open. These routes check their own device or
  // one-time action token.
  'GET /push/config',
  'POST /push/action',
  'POST /push/renew',
  'POST /push/unsubscribe',
]);

// Sessions are checked against the database on every request, so signing out, a new password,
// a changed role, and a removed or disabled account all count immediately.
async function resolveAccount(req: Request): Promise<Request['account']> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return undefined;
  const token = header.slice(7).trim();
  req.token = token;
  const user = await accountOf(token);
  if (!user) return undefined;
  return {
    userId: user.id,
    role: user.role,
    name: user.name,
    doctorApproved: user.role === 'doctor' && user.doctorStatus === 'approved',
  };
}

function requiredRole(path: string): UserRole {
  if (path.startsWith('/admin/')) return 'super_admin';
  if (path.startsWith('/doctor/')) return 'doctor';
  return 'user';
}

const SIGN_IN = { error: 'Please sign in to continue.' };
const NOT_ALLOWED = { error: 'This account is not allowed to use this feature.' };

/** Lets signed-in people through, and says who they are in req.account. */
export const requireAuth: RequestHandler = (req, res, next) =>
  route(async () => {
    req.account = await resolveAccount(req);
    if (!req.account) return res.status(401).json(SIGN_IN);
    setCurrentUserId(req.account.userId);
    next();
  })(req, res, next);

/** For the admin routes. guardApi has checked this already; this keeps them closed if that list is ever wrong. */
export const requireSuperAdmin: RequestHandler = (req, res, next) => {
  if (!req.account) return res.status(401).json(SIGN_IN);
  if (req.account.role !== 'super_admin') return res.status(403).json(NOT_ALLOWED);
  next();
};

export const guardApi: RequestHandler = (req, res, next) => {
  // Express ignores letter case and a trailing slash when it matches a route, so this must too
  const path = req.path.toLowerCase().replace(/\/$/, '');
  if (PUBLIC_API_ROUTES.has(`${req.method} ${path}`)) return next();
  if (path.startsWith('/family/')) return next(); // guarded inside createFamilyRouter
  requireAuth(req, res, (err) => {
    if (err) return next(err);
    const account = req.account!;
    // Open to every role, also to a doctor who is not approved yet
    if (path === '/auth/me') return next();
    if (account.role !== requiredRole(`${path}/`)) return res.status(403).json(NOT_ALLOWED);
    if (account.role === 'doctor' && !account.doctorApproved) {
      return res.status(403).json({ error: 'Your doctor account is waiting for admin approval.' });
    }
    next();
  });
};

/** The signed-in patient's own id. It never comes from the request's body or address. */
export function getPatientId(req: Request): string {
  if (req.account?.role !== 'user') throw new Error('getPatientId called without a signed-in patient');
  return req.account.userId;
}
