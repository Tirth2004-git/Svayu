import type { CookieOptions, Request, Response } from 'express';
import { endRefreshSession, type OpenedSession } from '../services/sessions.ts';
import type { Audience } from '../services/sessionPolicy.ts';

/**
 * Holds the refresh token, out of reach of scripts. Patient, doctor, admin and family sign-ins can be open side by
 * side, so each has its own. A cookie goes only to /api/auth, and never with a request that another site started.
 */
const cookieName = (audience: Audience) => `svayu_${audience}_session`;
const options = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/auth',
});

export function setSessionCookie(res: Response, session: OpenedSession): void {
  // Without an age, the browser forgets it when it closes
  const age = session.remember ? { maxAge: session.expiresAt - Date.now() } : {};
  res.cookie(cookieName(session.audience), session.refreshToken, { ...options(), ...age });
}

/** After signing in. An earlier session of the same kind in this browser is replaced, not left open. */
export async function startSession(req: Request, res: Response, session: OpenedSession): Promise<void> {
  const old = readSessionCookie(req, session.audience);
  if (old) await endRefreshSession(old);
  setSessionCookie(res, session);
}

export const clearSessionCookie = (res: Response, audience: Audience) => res.clearCookie(cookieName(audience), options());

export function readSessionCookie(req: Request, audience: Audience): string | undefined {
  const start = `${cookieName(audience)}=`;
  const found = (req.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(start));
  return found?.slice(start.length) || undefined;
}
