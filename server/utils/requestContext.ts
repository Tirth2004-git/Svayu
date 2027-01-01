import { AsyncLocalStorage } from 'node:async_hooks';

/** The API request that is being answered, so that code far from the route can log its id. */
export interface RequestContext {
  requestId: string;
  userId?: string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export const currentRequestId = () => requestContext.getStore()?.requestId;
export const currentUserId = () => requestContext.getStore()?.userId;

/** Auth middleware attaches the resolved account after the request context has started. */
export function setCurrentUserId(userId: string): void {
  const context = requestContext.getStore();
  if (context) context.userId = userId;
}
