import { getCloudinary } from './config.ts';
import type { StoredFile } from './upload.ts';

export const ACCESS_LINK_SECONDS = 5 * 60;

/** A signed link that stops working after five minutes. Check who is asking before calling this. */
export function createAccessLink(file: Pick<StoredFile, 'publicId' | 'resourceType' | 'format'>) {
  const expiresAt = Math.floor(Date.now() / 1000) + ACCESS_LINK_SECONDS;
  const url = getCloudinary().utils.private_download_url(
    file.publicId,
    file.resourceType === 'raw' ? '' : file.format, // A raw file's name already ends with its format
    { type: 'authenticated', resource_type: file.resourceType, expires_at: expiresAt, attachment: false },
  );
  return { url, expiresAt: new Date(expiresAt * 1000).toISOString() };
}
