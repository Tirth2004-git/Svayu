import { Setting } from '../models/index.ts';

const ADMIN_ID = 'admin-credential';

export interface AdminCredential {
  hash: string;
  salt: string;
  claimedAt: string;
}

export function findAdminCredential(): Promise<AdminCredential | null> {
  return Setting.collection.findOne({ _id: ADMIN_ID as never }) as Promise<AdminCredential | null>;
}

/** Returns false when admin access was already claimed, even if two people try at the same moment. */
export async function claimAdminCredential(credential: AdminCredential): Promise<boolean> {
  try {
    await Setting.collection.insertOne({ _id: ADMIN_ID as never, ...credential });
    return true;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return false;
    throw err;
  }
}
