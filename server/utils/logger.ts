/**
 * One JSON object per line, so any hosting platform can search and alert on it.
 * Callers pass only technical fields: never request bodies, names, phone numbers, tokens or addresses.
 */
type Fields = Record<string, string | number | boolean | undefined>;

function write(level: 'info' | 'warn' | 'error', event: string, fields: Fields = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, fields?: Fields) => write('info', event, fields),
  warn: (event: string, fields?: Fields) => write('warn', event, fields),
  error: (event: string, fields?: Fields) => write('error', event, fields),
};

/** The error's type and code location. The message is left out because it can quote patient data. */
export function errorFields(err: unknown): Fields {
  if (!(err instanceof Error)) return { errorName: typeof err };
  const code = (err as { code?: unknown }).code;
  return {
    errorName: err.name,
    errorCode: typeof code === 'string' || typeof code === 'number' ? code : undefined,
    errorAt: err.stack
      ?.split('\n')
      .filter((l) => /^\s+at /.test(l) && !l.includes('node_modules') && !l.includes('node:'))
      .slice(0, 3)
      .map((l) => l.trim())
      .join(' | '),
  };
}
