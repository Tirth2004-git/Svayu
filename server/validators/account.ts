import { z } from 'zod';
import { newPassword } from './auth.ts';

const password = z.string().min(1).max(128);
/** Six digits from the app, or a recovery code. */
const code = z.string().trim().max(20).optional();

export const confirmIdentitySchema = z.object({ password, code });
export const changePasswordSchema = z.object({ currentPassword: password, newPassword, code });
/** From an authenticator app or an email. */
export const sixDigitCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/) });
/** The word is typed by hand, as the last of three steps. */
export const eraseSchema = z.object({ password, code, confirm: z.literal('DELETE') });
