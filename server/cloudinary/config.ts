/**
 * Private file storage. Server only: never import this from frontend code (src/).
 * The account, key and secret come from CLOUDINARY_URL and are never sent to a browser.
 */
import { v2 as cloudinary } from 'cloudinary';

export function isCloudinaryConfigured(): boolean {
  return /^cloudinary:\/\/[^:]+:[^@]+@.+/.test(process.env.CLOUDINARY_URL?.trim() || '');
}

let ready = false;
export function getCloudinary(): typeof cloudinary {
  if (!isCloudinaryConfigured()) throw new Error('CLOUDINARY_URL is not set.');
  if (!ready) {
    cloudinary.config(true); // Reads CLOUDINARY_URL
    cloudinary.config({ secure: true });
    ready = true;
  }
  return cloudinary;
}
