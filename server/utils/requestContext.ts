import { AsyncLocalStorage } from 'node:async_hooks';

/** The API request that is being answered, so that code far from the route can log its id. */
export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

export const currentRequestId = () => requestContext.getStore()?.requestId;
