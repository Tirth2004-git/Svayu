import type { ClientSession } from 'mongoose';
import { findRecords, inTransaction, load, type RecordKey, RECORDS } from '../repositories/records.ts';
import { addAuditLog } from './audit.ts';
import { forgetSessions } from './sessions.ts';
import { deleteQueuedFiles, forgetUploads } from './uploads.ts';

// Public reference data, plus collections that need more than a simple delete (see below)
const HANDLED_SEPARATELY = new Set<RecordKey>(['hospitals', 'medicineReference', 'auditLogs', 'uploads']);

/**
 * Removes everything held about one patient: health records, files, reminders, recipes, the family
 * group they own, audit entries about them, and their sign-in account.
 *
 * It sweeps every collection by owner instead of naming each one, so a collection added later is
 * covered if its records carry patientId, ownerId, familyGroupId, memberId or userId.
 */
export async function erasePatientData(patientId: string): Promise<void> {
  await inTransaction((session) => sweep(patientId, session));
  // Again, for anything another request was still writing during the first pass
  await sweep(patientId);
  await forgetSessions(patientId);

  const store = await load({}, ['auditLogs']);
  addAuditLog(store, 'patient', 'Patient', 'DATA_ERASURE', 'erased-patient', 'Erased all data held for one patient');
  await store.save();
  void deleteQueuedFiles();
}

async function sweep(patientId: string, session?: ClientSession): Promise<void> {
  const members = await findRecords('familyMembers', { familyGroupId: patientId });
  const memberIds = members.map((m) => m.id);
  const belongsToPatient = {
    $or: [
      { _id: patientId },
      { patientId },
      { ownerId: patientId },
      { familyGroupId: patientId },
      { userId: patientId },
      { memberId: { $in: memberIds } },
    ],
  };
  const erasedIds: string[] = [patientId];

  // The account goes first: from then on nothing new can be saved for it
  const keys = (Object.keys(RECORDS) as RecordKey[]).sort((a, b) => Number(b === 'users') - Number(a === 'users'));
  for (const key of keys) {
    if (HANDLED_SEPARATELY.has(key)) continue;
    const { collection } = RECORDS[key].model;
    const ids = await collection.find(belongsToPatient as object, { session, projection: { _id: 1 } }).toArray();
    if (ids.length === 0) continue;
    erasedIds.push(...ids.map((d) => String(d._id)));
    await collection.deleteMany({ _id: { $in: ids.map((d) => d._id) } }, { session });
  }
  await forgetUploads({ patientId }, session);
  // Audit details can hold names and readings, so entries about the erased records go too
  await RECORDS.auditLogs.model.collection.deleteMany(
    { $or: [{ target: { $in: erasedIds } }, { actorId: { $in: erasedIds } }] },
    { session },
  );
}
