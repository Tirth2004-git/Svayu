import crypto from 'crypto';
import type { AuditLog, StoreData, UserRole } from '../types.ts';

/** The log keeps the names it has always used, so that old and new entries are found together. */
const NAME_IN_LOG = { user: 'patient', super_admin: 'admin' } as const;

/** Adds an entry to the audit log. It is saved together with the change it describes. */
export function addAuditLog(
  store: Pick<StoreData, 'auditLogs'>,
  actorRole: AuditLog['actorRole'] | UserRole,
  actorName: string,
  action: string,
  target: string,
  detail: string,
  extra: Pick<AuditLog, 'actorId' | 'outcome'> = {},
): void {
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    actorRole: actorRole === 'user' || actorRole === 'super_admin' ? NAME_IN_LOG[actorRole] : actorRole,
    actorName,
    action,
    target,
    detail,
    ...extra,
  });
}
