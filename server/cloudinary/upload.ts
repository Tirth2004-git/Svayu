import crypto from 'crypto';
import type { UploadKind } from '../types.ts';
import type { DetectedFile } from '../utils/fileType.ts';
import { getCloudinary } from './config.ts';

export interface StoredFile {
  publicId: string;
  resourceType: 'image' | 'raw';
  format: string;
  bytes: number;
}

const UPLOAD_TIMEOUT_MS = 60_000;

/** Stores a file so that it can only be opened through a signed link from createAccessLink. */
export function uploadPrivateFile(data: Buffer, kind: UploadKind, file: DetectedFile): Promise<StoredFile> {
  // Cloudinary may rewrite what it stores as an image. A scan must come back exactly as it was sent, so
  // only profile photos are stored that way.
  const resourceType = kind === 'profile' ? 'image' : 'raw';
  // Random name: it holds nothing about the patient or the original file name
  const name = `svayu/${kind}/${crypto.randomUUID()}`;
  const publicId = resourceType === 'raw' ? `${name}.${file.extension}` : name;
  return new Promise((resolve, reject) => {
    const stream = getCloudinary().uploader.upload_stream(
      {
        type: 'authenticated',
        resource_type: resourceType,
        public_id: publicId,
        overwrite: false,
        timeout: UPLOAD_TIMEOUT_MS,
      },
      (error, result) => {
        if (error || !result) return reject(new Error('The file could not be stored.'));
        resolve({
          publicId: result.public_id,
          resourceType,
          format: file.extension,
          bytes: result.bytes ?? data.length,
        });
      },
    );
    stream.on('error', reject);
    stream.end(data);
  });
}
