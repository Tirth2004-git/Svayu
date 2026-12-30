import crypto from 'crypto';
import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { logger } from '../utils/logger.ts';
import { requestContext } from '../utils/requestContext.ts';

const PRODUCTION = process.env.NODE_ENV === 'production';

export const securityHeaders = helmet({
  // Vite's development server needs inline scripts, so the strict policy applies to the built app
  contentSecurityPolicy: PRODUCTION && {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'], // React writes style attributes
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      workerSrc: ["'self'"],
      manifestSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
  // Only browsers that reached the app over HTTPS act on this
  strictTransportSecurity: PRODUCTION && { maxAge: 31_536_000, includeSubDomains: false },
  referrerPolicy: { policy: 'no-referrer' },
  crossOriginResourcePolicy: { policy: 'same-origin' },
});

/** Health answers must not be kept by a browser or proxy cache. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

/**
 * The app and its API share one address, so other sites are refused. APP_URL is allowed as well,
 * for a proxy that changes the Host header.
 */
export const sameSiteOnly: RequestHandler = (req, res, next) => {
  const { origin } = req.headers;
  if (!origin) return next();
  let allowed = false;
  try {
    allowed = new URL(origin).hostname === req.hostname || origin === new URL(process.env.APP_URL || '').origin;
  } catch {
    // An unreadable Origin or APP_URL is not a match
  }
  if (!allowed) return res.status(403).json({ error: 'Requests from other websites are not allowed.' });
  next();
};

/** One line per API request. The address is logged without its query, which can hold a token or a search. */
export const logRequests: RequestHandler = (req, res, next) => {
  req.requestId = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    if (!req.originalUrl.startsWith('/api/') || req.originalUrl === '/api/health') return;
    // The route's pattern, such as /medicines/:id, so that no record id is logged
    const path = req.route ? `${req.baseUrl}${req.route.path}` : '(no route)';
    const fields = {
      requestId: req.requestId,
      method: req.method,
      path,
      status: res.statusCode,
      ms: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
    };
    if (res.statusCode >= 500) logger.error('request', fields);
    else logger.info('request', fields);
  });
  requestContext.run({ requestId: req.requestId }, () => next());
};
