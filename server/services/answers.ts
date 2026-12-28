/**
 * Rules for answers to reminders. An answer given without internet arrives later with the time it was
 * really given, so that it cannot replace a newer one from another device.
 */

/** When the person answered. A fast device clock cannot put an answer in the future. */
export function answerTime(answeredAt: string | undefined): Date {
  return new Date(Math.min(answeredAt ? Date.parse(answeredAt) : Infinity, Date.now()));
}

/**
 * True when the saved answer must stay. Only a person's answer has answeredAt, so a dose the server
 * marked as missed by itself can always be corrected. "pending" is not an answer and replaces nothing.
 */
export function keepsSavedAnswer(
  saved: { answeredAt?: string; status: string } | undefined,
  status: string,
  at: Date,
): boolean {
  if (!saved || saved.status === 'pending') return false;
  return status === 'pending' || (saved.answeredAt !== undefined && Date.parse(saved.answeredAt) > at.getTime());
}

export const snoozeEnd = (at: Date, minutes: number) => new Date(at.getTime() + minutes * 60_000).toISOString();
