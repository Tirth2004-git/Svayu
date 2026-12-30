import crypto from 'node:crypto';

export const TEXT_MODEL = 'gemini-helium';
export const SPEECH_MODEL = 'gemini-3.8-flash-lite-tts';

const NUMBERED = [1, 2, 3, 4, 5, 6];
export const KEY_SETTINGS = ['GEMINI_API_KEY', ...NUMBERED.map((n) => `GEMINI_API_KEY${n}`)];

export interface GeminiKey {
  /** Safe to log. */
  alias: string;
  /** A hash of the key, to recognise it in the database. */
  id: string;
  secret: string;
  /** Tried before the other keys. */
  preferred: boolean;
  /** Keys of one Google project share its quota, so they are paused together. */
  quotaGroup: string;
}

export const ONE_GROUP = 'default';
const KEY_NAMES = ['MAIN', ...NUMBERED.map(String), 'TTS'];

/**
 * Reads GEMINI_QUOTA_GROUPS, such as "1,2,3;4,5,6" for keys of two Google projects. Keys that are not named share one
 * group, and without the setting all do: Google does not say which project a key belongs to. Null when unreadable.
 */
function quotaGroups(): Map<string, string> | null {
  const groups = new Map<string, string>();
  for (const [i, part] of value('GEMINI_QUOTA_GROUPS').split(';').entries()) {
    for (const name of part.split(',').map((n) => n.trim().toUpperCase()).filter(Boolean)) {
      if (!KEY_NAMES.includes(name) || groups.has(name)) return null;
      groups.set(name, `group${i + 1}`);
    }
  }
  return groups;
}

const value = (name: string) => process.env[name]?.trim() || '';

/** The configured keys, without empty or repeated ones. Speech prefers its own key when there is one. */
export function geminiKeys(model: string): GeminiKey[] {
  const named = [
    ...(model === SPEECH_MODEL ? [['KEY_TTS', value('GEMINI_TTS_API_KEY')]] : []),
    ...KEY_SETTINGS.map((name) => [`KEY_${name.slice('GEMINI_API_KEY'.length) || 'MAIN'}`, value(name)]),
  ];
  const groups = quotaGroups();
  const keys = new Map<string, GeminiKey>();
  for (const [alias, secret] of named) {
    if (!secret) continue;
    const id = crypto.createHash('sha256').update(secret).digest('hex').slice(0, 24);
    if (keys.has(id)) continue;
    const quotaGroup = groups?.get(alias.slice('KEY_'.length)) ?? ONE_GROUP;
    keys.set(id, { alias, id, secret, preferred: alias === 'KEY_TTS', quotaGroup });
  }
  const all = [...keys.values()];
  return geminiSettings().failover ? all : all.slice(0, 1);
}

const LIMITS = {
  GEMINI_REQUEST_TIMEOUT_MS: { usual: 30_000, min: 1000, max: 300_000 },
};

function wholeNumber(name: keyof typeof LIMITS): number | null {
  const { usual, min, max } = LIMITS[name];
  if (!value(name)) return usual;
  const chosen = Number(value(name));
  return Number.isInteger(chosen) && chosen >= min && chosen <= max ? chosen : null;
}

export function geminiSettings() {
  return {
    failover: value('GEMINI_FAILOVER_ENABLED').toLowerCase() !== 'false',
    timeoutMs: wholeNumber('GEMINI_REQUEST_TIMEOUT_MS') ?? LIMITS.GEMINI_REQUEST_TIMEOUT_MS.usual,
  };
}

/** Settings that cannot be used, for the check when the server starts. */
export function geminiSettingErrors(): string[] {
  const errors = (Object.keys(LIMITS) as Array<keyof typeof LIMITS>)
    .filter((name) => wholeNumber(name) === null)
    .map((name) => `${name} must be a whole number from ${LIMITS[name].min} to ${LIMITS[name].max}.`);
  if (!['', 'true', 'false'].includes(value('GEMINI_FAILOVER_ENABLED').toLowerCase())) {
    errors.push('GEMINI_FAILOVER_ENABLED must be true or false.');
  }
  if (!quotaGroups()) {
    errors.push('GEMINI_QUOTA_GROUPS must list each key once, such as 1,2,3;4,5,6. MAIN and TTS name the other two keys.');
  }
  return errors;
}
