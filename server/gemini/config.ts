/** Every AI feature uses these. Both are offered in Gemini's paid tier; see docs/GEMINI.md. */
export const TEXT_MODEL = 'gemini-helium';
export const SPEECH_MODEL = 'gemini-3.8-flash-lite-tts';

const value = (name: string) => process.env[name]?.trim() || '';

/** The one key of the app. Never log it or send it to a browser. */
export const geminiKey = () => value('GEMINI_API_KEY');

const TIMEOUT = { usual: 30_000, min: 1000, max: 300_000 };

function chosenTimeout(): number | null {
  if (!value('GEMINI_REQUEST_TIMEOUT_MS')) return TIMEOUT.usual;
  const chosen = Number(value('GEMINI_REQUEST_TIMEOUT_MS'));
  return Number.isInteger(chosen) && chosen >= TIMEOUT.min && chosen <= TIMEOUT.max ? chosen : null;
}

export const requestTimeoutMs = () => chosenTimeout() ?? TIMEOUT.usual;

const NO_LONGER_USED = [
  ...[1, 2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY${n}`),
  'GEMINI_TTS_API_KEY',
  'GEMINI_FAILOVER_ENABLED',
  'GEMINI_QUOTA_GROUPS',
];

/** For the check when the server starts. Names settings and never repeats their values. */
export function checkGeminiSettings(): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (chosenTimeout() === null) {
    errors.push(`GEMINI_REQUEST_TIMEOUT_MS must be a whole number from ${TIMEOUT.min} to ${TIMEOUT.max}.`);
  }
  if (!geminiKey()) warnings.push('GEMINI_API_KEY is not set: AI features are switched off.');
  else if (/\s/.test(geminiKey())) errors.push('GEMINI_API_KEY contains a space or line break. Copy the key again.');
  const unused = NO_LONGER_USED.filter(value);
  if (unused.length > 0) warnings.push(`${unused.join(', ')} no longer used: all AI features use GEMINI_API_KEY. Remove it.`);
  return { errors, warnings };
}
