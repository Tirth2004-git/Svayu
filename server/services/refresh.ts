/** Gives a browser with a valid refresh cookie a new access token. Who it is and what they may do is read again each time. */
import { familyAccess } from '../family.ts';
import { findRecords } from '../repositories/records.ts';
import { publicUser, userToken } from './accounts.ts';
import { audienceOf } from './roles.ts';
import { endSessionById, type OpenedSession, type SessionRecord, useRefreshToken } from './sessions.ts';
import type { Audience } from './sessionPolicy.ts';

export interface Access {
  token: string;
  user: { id: string; name: string; role: string; email?: string };
}

async function userAccess(session: SessionRecord): Promise<Access | null> {
  const [user] = await findRecords('users', { _id: session.userId });
  if (!user || audienceOf(user.role) !== session.audience || user.accountStatus === 'disabled' || (user.sessionVersion ?? 0) !== session.sessionVersion) return null;
  return { token: userToken(user, session), user: publicUser(user) };
}

const ACCESS: Record<Audience, (session: SessionRecord) => Promise<Access | null>> = {
  patient: userAccess,
  doctor: userAccess,
  admin: userAccess,
  family: familyAccess,
};

/** Null when the person has to sign in again. */
export async function refreshAccess(audience: Audience, refreshToken: string): Promise<{ access: Access; session: OpenedSession } | null> {
  const used = await useRefreshToken(refreshToken, audience);
  if (!used) return null;
  const access = await ACCESS[audience](used.record);
  if (access) return { access, session: used.opened };
  await endSessionById(used.record.userId, used.record._id);
  return null;
}
