export interface DatabaseProblem {
  status: 400 | 409 | 503;
  message: string;
  event: string;
  /** Names of the fields that were refused. Never their values, which can be health data. */
  fields?: string;
}

const UNREACHABLE = new Set([
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoServerSelectionError',
  'MongooseServerSelectionError',
  'MongoNotConnectedError',
  'MongoTopologyClosedError',
  'MongoPoolClearedError',
  'MongoPoolClosedError',
  'MongoClientClosedError',
  'MongoWaitQueueTimeoutError',
  'MongoOperationTimeoutError',
  'MongoWriteConcernError',
]);

/** What a MongoDB or Mongoose error means for the person using the app, or null for any other error. */
export function describeDatabaseError(err: unknown): DatabaseProblem | null {
  if (!(err instanceof Error)) return null;
  const { name, code, errors, path } = err as Error & { code?: unknown; errors?: object; path?: string };

  if (name === 'ValidationError' || name === 'StrictModeError' || name === 'CastError') {
    return {
      status: 400,
      message: 'Some of these details are not valid. Please check them and try again.',
      event: 'record_refused',
      fields: errors ? Object.keys(errors).join(',') : path,
    };
  }
  if (code === 11000) {
    return { status: 409, message: 'This has already been saved. Please refresh and try again.', event: 'duplicate_record' };
  }
  if (UNREACHABLE.has(name) || (name === 'MongooseError' && /buffering timed out/.test(err.message))) {
    return {
      status: 503,
      message: 'Your data cannot be reached right now. Please try again in a moment.',
      event: 'database_unavailable',
    };
  }
  return null;
}
