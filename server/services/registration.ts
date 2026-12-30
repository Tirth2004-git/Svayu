/** Creates an account only after a code sent to its email address was entered. */
import crypto from 'crypto';
import type { z } from 'zod';
import { openFields, sealFields } from '../encryption.ts';
import { PendingRegistration } from '../models/index.ts';
import { emailLookup } from '../repositories/records.ts';
import { checkEmailAvailable, CODE_MS, COOLDOWN_MS, MAX_CODE_ATTEMPTS, refuseWhileCooling, requireDelivered, sendEmail } from '../utils/email.ts';
import { registrationEmail } from '../utils/emailTemplates.ts';
import { HttpError } from '../utils/http.ts';
import type { registerAccountSchema } from '../validators/auth.ts';
import { checkNewAccount, createAccount, type NewAccount } from './accounts.ts';
import { hashPassword, verifyPassword } from './auth.ts';
import type { Device } from './sessions.ts';

/** Time to finish, new codes included. */
const KEEP_MS = 30 * 60_000;
const NOT_SET_UP = 'New accounts cannot be created yet, because sending email is not set up on the server.';
const START_AGAIN = 'This registration has expired. Please start again.';

const { collection } = PendingRegistration;
const context = (id: string) => `pending_registrations/${id}`;
const hashTicket = (ticket: string) => crypto.createHash('sha256').update(ticket).digest('hex');
const newCode = () => String(crypto.randomInt(1_000_000)).padStart(6, '0');

/** Sends the code. When it certainly did not go out, the person may try again at once. */
async function deliver(id: string, email: string, code: string, codeHash: string) {
  const delivery = await sendEmail(email, registrationEmail(code, CODE_MS), `[Svayu dev registration code] ${code}`);
  if (delivery === 'failed') {
    await collection.updateOne({ _id: id as never, codeHash }, { $unset: { codeHash: '', codeSalt: '', sentAt: '' } });
  }
  return delivery;
}

const sentRecently = () => ({ $gt: new Date(Date.now() - COOLDOWN_MS) });

async function refuseIfCooling(id: string) {
  const pending = await collection.findOne({ _id: id as never });
  if (pending?.sentAt) refuseWhileCooling(pending.sentAt.getTime());
}

export async function startRegistration(input: z.infer<typeof registerAccountSchema>) {
  await checkEmailAvailable(NOT_SET_UP);
  await checkNewAccount(input);
  const email = input.email.toLowerCase();
  const id = emailLookup(email);
  await refuseIfCooling(id);

  const { password, ...details } = input;
  const [secret, code, ticket] = [await hashPassword(password), newCode(), crypto.randomBytes(32).toString('base64url')];
  const { hash: codeHash, salt: codeSalt } = await hashPassword(code);
  const account: NewAccount = { ...details, email, passwordHash: secret.hash, passwordSalt: secret.salt };
  const now = Date.now();
  try {
    // Matches only when no code went out in the last minute, so two taps send one email
    await collection.updateOne(
      { _id: id as never, sentAt: { $not: sentRecently() } },
      {
        $set: {
          ticketHash: hashTicket(ticket),
          codeHash,
          codeSalt,
          codeExpiresAt: new Date(now + CODE_MS),
          attempts: 0,
          sentAt: new Date(now),
          expireAt: new Date(now + KEEP_MS),
          sealed: sealFields(account, context(id)),
        },
      },
      { upsert: true },
    );
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    refuseWhileCooling(now);
  }
  requireDelivered(await deliver(id, email, code, codeHash));
  return { verificationRequired: true as const, registrationId: ticket, email, expiresInSeconds: CODE_MS / 1000, resendInSeconds: COOLDOWN_MS / 1000 };
}

export async function resendRegistrationCode(input: { email: string; registrationId: string }) {
  await checkEmailAvailable(NOT_SET_UP);
  const id = emailLookup(input.email);
  const mine = { _id: id as never, ticketHash: hashTicket(input.registrationId), expireAt: { $gt: new Date() } };
  const pending = await collection.findOne(mine);
  if (!pending) throw new HttpError(400, START_AGAIN);
  if (pending.sentAt) refuseWhileCooling(pending.sentAt.getTime());
  const code = newCode();
  const { hash: codeHash, salt: codeSalt } = await hashPassword(code);
  const now = Date.now();
  const saved = await collection.updateOne(
    { ...mine, sentAt: { $not: sentRecently() } },
    { $set: { codeHash, codeSalt, codeExpiresAt: new Date(now + CODE_MS), attempts: 0, sentAt: new Date(now) } },
  );
  if (saved.matchedCount === 0) refuseWhileCooling(now);
  requireDelivered(await deliver(id, input.email.toLowerCase(), code, codeHash));
  return { ok: true, expiresInSeconds: CODE_MS / 1000, resendInSeconds: COOLDOWN_MS / 1000 };
}

export async function finishRegistration(input: { email: string; registrationId: string; code: string }, device: Device) {
  const id = emailLookup(input.email);
  const mine = { _id: id as never, ticketHash: hashTicket(input.registrationId) };
  // Counted before the code is compared, so that many guesses at the same moment cannot pass the limit
  const pending = await collection.findOneAndUpdate(
    { ...mine, codeHash: { $exists: true }, codeExpiresAt: { $gt: new Date() }, attempts: { $lt: MAX_CODE_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  );
  if (!pending) throw new HttpError(400, 'This code has expired or was tried too often. Please ask for a new one.');
  if (!(await verifyPassword(input.code, pending.codeHash, pending.codeSalt))) {
    const left = MAX_CODE_ATTEMPTS - pending.attempts;
    throw new HttpError(403, left > 0 ? 'That code is not correct.' : 'That code is not correct. Please ask for a new one.', { attemptsLeft: left });
  }
  const account = openFields(pending.sealed, context(id)) as unknown as NewAccount;
  // Only one account can have an address, so a code that is sent twice at once still makes one
  const session = await createAccount(account, device, new Date().toISOString());
  await collection.deleteOne(mine);
  return session;
}
