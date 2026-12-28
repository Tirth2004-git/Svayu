import { defineModel, EXPIRES } from './shared.ts';

/** Sessions that were signed out before they expired. The id is a hash, so it cannot be used to sign in. */
export const EndedSession = defineModel('EndedSession', 'ended_sessions', {}, [EXPIRES]);
