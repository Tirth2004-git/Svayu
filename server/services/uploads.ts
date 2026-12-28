import crypto from 'crypto';
import type { ClientSession } from 'mongoose';
import { isCloudinaryConfigured } from '../cloudinary/config.ts';
import { deletePrivateFile } from '../cloudinary/delete.ts';
import { uploadPrivateFile } from '../cloudinary/upload.ts';
import { FileDeletion } from '../models/index.ts';
import { ConflictError, decodeRecord, inTransaction, loadForPatient, RECORDS } from '../repositories/records.ts';
import type { UploadKind, UploadRecord } from '../types.ts';
import type { DetectedFile } from '../utils/fileType.ts';
import { makeId } from '../utils/ids.ts';
import { ensureProfile } from './patientDefaults.ts';
import { errorFields, logger } from '../utils/logger.ts';

/** Stores a private file for a patient. Nothing is left in Cloudinary if its record cannot be saved. */
export async function storeUpload(
  patientId: string,
  kind: UploadKind,
  data: Buffer,
  file: DetectedFile,
  fileName: string,
): Promise<UploadRecord> {
  const stored = await uploadPrivateFile(data, kind, file);
  const upload: UploadRecord = {
    id: makeId('upl'),
    patientId,
    kind,
    ...stored,
    mimeType: file.mimeType,
    fileName: fileName.slice(0, 200),
    createdAt: new Date().toISOString(),
  };
  try {
    const store = await loadForPatient(patientId, [], ['uploads']);
    store.uploads.unshift(upload);
    await store.save();
  } catch (err) {
    await queueFileDeletion([upload]);
    throw err;
  }
  return upload;
}

/** Makes a new upload the patient's photo and removes the one it replaces. */
export async function useAsProfilePhoto(patientId: string, uploadId: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const store = await loadForPatient(patientId, ['patientProfiles']);
      const profile = ensureProfile(store, patientId);
      const previous = profile.photoUploadId;
      Object.assign(profile, { photoUploadId: uploadId, updatedAt: new Date().toISOString() });
      await store.save();
      if (previous) await removeUpload(patientId, previous);
      return;
    } catch (err) {
      // The file is already stored, so a clash with another change is tried again here and not by the route
      if (err instanceof ConflictError && attempt < 5) continue;
      await removeUpload(patientId, uploadId).catch(() => {});
      throw err;
    }
  }
}

/** For analysis routes, where the result matters more than keeping the original. */
export async function tryStoreUpload(...args: Parameters<typeof storeUpload>): Promise<UploadRecord | null> {
  if (!isCloudinaryConfigured()) return null;
  try {
    return await storeUpload(...args);
  } catch (err) {
    logger.error('upload_not_stored', { kind: args[1], ...errorFields(err) });
    return null;
  }
}

async function queueFileDeletion(files: Pick<UploadRecord, 'publicId' | 'resourceType'>[], session?: ClientSession) {
  if (files.length === 0) return;
  await FileDeletion.collection.insertMany(
    files.map((f) => ({
      _id: crypto.randomUUID() as never,
      publicId: f.publicId,
      resourceType: f.resourceType,
      attempts: 0,
      requestedAt: new Date(),
    })),
    { session },
  );
}

/**
 * Forgets matching uploads and queues their files for deletion in one step, so that a file is never
 * left behind in Cloudinary because a network call failed.
 */
export async function forgetUploads(
  where: { patientId: string; _id?: string },
  session?: ClientSession,
): Promise<number> {
  const uploads = RECORDS.uploads.model.collection;
  const docs = await uploads.find(where as object, { session }).toArray();
  if (docs.length === 0) return 0;
  await queueFileDeletion(
    docs.map((d) => decodeRecord('uploads', d as never) as UploadRecord),
    session,
  );
  await uploads.deleteMany({ _id: { $in: docs.map((d) => d._id) } }, { session });
  return docs.length;
}

export async function removeUpload(patientId: string, uploadId: string): Promise<boolean> {
  const removed = await inTransaction((session) => forgetUploads({ patientId, _id: uploadId }, session));
  if (removed > 0) void deleteQueuedFiles();
  return removed > 0;
}

let deleting = false;
/** Deletes queued files from Cloudinary. A file that fails stays queued for the next run. */
export async function deleteQueuedFiles(): Promise<void> {
  if (deleting || !isCloudinaryConfigured()) return;
  deleting = true;
  try {
    const queued = await FileDeletion.collection.find({}).sort({ attempts: 1, requestedAt: 1 }).limit(100).toArray();
    for (const file of queued) {
      try {
        await deletePrivateFile(file.publicId, file.resourceType);
        await FileDeletion.collection.deleteOne({ _id: file._id });
      } catch {
        await FileDeletion.collection.updateOne({ _id: file._id }, { $inc: { attempts: 1 } });
        logger.warn('file_deletion_failed', { attempts: file.attempts + 1 });
      }
    }
  } catch (err) {
    logger.error('file_deletion_run_failed', errorFields(err));
  } finally {
    deleting = false;
  }
}
