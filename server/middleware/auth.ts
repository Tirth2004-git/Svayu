import type { Request, RequestHandler } from 'express';
import { accountOf } from '../services/accounts.ts';
import { isAdminSession } from '../services/adminAuth.ts';
import type { UserRole } from '../types.ts';
import { route } from '../utils/http.ts';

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
  'GET /admin/status',
  'POST /admin/claim',
  'POST /admin/login',
  'POST /auth/register',
  'POST /auth/register/resend',
  'POST /auth/register/verify',
  'POST /auth/login',
  'POST /auth/forgot-password',
  'POST /auth/reset-password',
  // Called by the service worker with no app open. These routes check their own device or
  // one-time action token.
  'GET /push/config',
  'POST /push/action',
  'POST /push/renew',
  'POST /push/unsubscribe',
]);

// Sessions are checked against the database on every request, so signing out, a new password or
// passcode, and a removed or disabled account all count immediately.
async function resolveAccount(req: Request): Promise<Request['account']> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return undefined;
  const token = header.slice(7).trim();
  req.token = token;
  const user = await accountOf(token);
  if (!user) {
    return (await isAdminSession(token)) ? { userId: 'admin-root', role: 'admin', name: 'Svayu Admin' } : undefined;
  }
  return {
    userId: user.id,
    role: user.role,
    name: user.name,
    doctorApproved: user.role === 'doctor' && user.doctorStatus === 'approved',
  };
}

function requiredRole(path: string): UserRole {
  if (path.startsWith('/admin/')) return 'admin';
  if (path.startsWith('/doctor/')) return 'doctor';
  return 'patient';
}

export const guardApi: RequestHandler = (req, res, next) => {
  // Express ignores letter case and a trailing slash when it matches a route, so this must too
  const path = req.path.toLowerCase().replace(/\/$/, '');
  if (PUBLIC_API_ROUTES.has(`${req.method} ${path}`)) return next();
  if (path.startsWith('/family/')) return next(); // guarded inside createFamilyRouter
  return route(async () => {
    const account = await resolveAccount(req);
    if (!account) return res.status(401).json({ error: 'Please sign in to continue.' });
    // Anyone may sign out, also a doctor who is not approved yet
    if (path === '/auth/logout') return next();
    if (account.role !== requiredRole(`${path}/`)) {
      return res.status(403).json({ error: 'This account is not allowed to use this feature.' });
    }
    if (account.role === 'doctor' && !account.doctorApproved) {
      return res.status(403).json({ error: 'Your doctor account is waiting for admin approval.' });
    }
    req.account = account;
    next();
  })(req, res, next);
};

/** The signed-in patient's own id. It never comes from the request's body or address. */
export function getPatientId(req: Request): string {
  if (req.account?.role !== 'patient') throw new Error('getPatientId called without a signed-in patient');
  return req.account.userId;
}
