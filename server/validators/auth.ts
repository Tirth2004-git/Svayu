import { z } from 'zod';

const COMMON = new Set(
  `password12 password123 password1234 password12345 passw0rd123 1234567890 12345678910 123456789012 0123456789
  0987654321 9876543210 qwertyuiop qwerty1234 qwerty12345 qwerty123456 1q2w3e4r5t 1qaz2wsx3edc q1w2e3r4t5 abcdefghij
  abcd123456 abc1234567 iloveyou12 iloveyou123 letmein123 welcome123 welcome1234 administrator admin12345 admin123456
  india12345 india123456 krishna123 ganesh1234 jaimatadi1 svayu12345 svayu123456`.split(/\s+/),
);

/** For new passwords only. People with a shorter one can still sign in. */
export const newPassword = z
  .string()
  .min(10, 'Please choose a password with at least 10 characters.')
  .max(128, 'Please choose a password with at most 128 characters.')
  .refine((p) => !COMMON.has(p.toLowerCase()) && new Set(p).size >= 4, {
    message: 'That password is too easy to guess. Please choose another one.',
  });

const email = z.string().email().max(180);

export const registerAccountSchema = z
  .object({
    name: z.string().min(2).max(120),
    email,
    password: newPassword,
    role: z.enum(['user', 'doctor']).default('user'),
    registrationNumber: z.string().trim().max(60).optional(),
    specialization: z.string().trim().max(80).optional(),
  })
  .refine((a) => a.password.toLowerCase() !== a.email.toLowerCase(), {
    path: ['password'],
    message: 'Your password must not be your email address.',
  });

const registration = { email, registrationId: z.string().min(20).max(100) };
export const resendRegistrationSchema = z.object(registration);
export const finishRegistrationSchema = z.object({ ...registration, code: z.string().trim().regex(/^\d{6}$/) });

const EMAIL_NEEDED = 'Please enter your email address.';
const PASSWORD_NEEDED = 'Please enter your password.';

export const signInSchema = z.object({
  email: z
    .string(EMAIL_NEEDED)
    .trim()
    .min(1, EMAIL_NEEDED)
    .max(180, 'That email address is too long.')
    .email('Please enter a complete email address, such as name@example.com.'),
  password: z.string(PASSWORD_NEEDED).min(1, PASSWORD_NEEDED).max(128, 'That password is too long.'),
  code: z.string().trim().max(20).optional(), // Only with two-step sign-in
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({ token: z.string().min(20).max(600), password: newPassword });
