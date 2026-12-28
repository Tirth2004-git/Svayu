import crypto from 'crypto';
import type { AuditLog, StoreData } from '../types.ts';

/** Adds an entry to the audit log. It is saved together with the change it describes. */
export function addAuditLog(
  store: Pick<StoreData, 'auditLogs'>,
  actorRole: AuditLog['actorRole'],
  actorName: string,
  action: string,
  target: string,
  detail: string,
  extra: Pick<AuditLog, 'actorId' | 'outcome'> = {},
): void {
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    actorRole,
    actorName,
    action,
    target,
    detail,
    ...extra,
  });
}
