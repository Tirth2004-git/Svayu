import { getCloudinary } from './config.ts';

/** Removes a file and its cached copies. Succeeds when the file is already gone. */
export async function deletePrivateFile(publicId: string, resourceType: string): Promise<void> {
  const { result } = await getCloudinary().uploader.destroy(publicId, {
    type: 'authenticated',
    resource_type: resourceType,
    invalidate: true,
  });
  if (result !== 'ok' && result !== 'not found') throw new Error('The file could not be deleted.');
}
