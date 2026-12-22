import { rateLimit as expressRateLimit, ipKeyGenerator } from 'express-rate-limit';
import type { AuthRequest } from './auth';
import { clientIp } from '../web/clientIp';
import { securityEvent } from '../security/events';

// Rate limiting. The implementation is the widely used express-rate-limit library (no home-made security
// code); only the shared settings and the Finnish messages are here. The counters are in memory: enough for
// one server process, and they reset on start.

export { clientIp } from '../web/clientIp';

interface LimitOptions {
  windowMs: number;
  max: number;
  message: string;
  // Name of the limit in the log (e.g. 'auth'), so that hits on different limits can be told apart
  name: string;
  // Counts per user (after login) instead of per IP address
  perUser?: boolean;
}

export function rateLimit({ windowMs, max, message, name, perUser = false }: LimitOptions) {
  return expressRateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // IPv6 addresses are grouped by subnet (ipKeyGenerator), so the limit cannot be avoided by changing the
    // address
    keyGenerator: (req: AuthRequest) => (perUser && req.userId ? `user:${req.userId}` : ipKeyGenerator(clientIp(req))),
    handler: (req: AuthRequest, res) => {
      securityEvent('rate_limited', { req, userId: req.userId ?? null, details: { limit: name, path: req.path } });
      res.status(429).json({ error: message });
    },
  });
}

// A general ceiling for the whole API: normal use stays well below it, a scripted flood does not
export const apiLimit = rateLimit({ name: 'api', windowMs: 60 * 1000, max: 300, message: 'Too many requests. Wait a moment.' });

// Actions that confirm the password (changing the password or e-mail, deleting the account): stops someone
// from guessing the password with a stolen login token
export const sensitiveLimit = rateLimit({
  name: 'sensitive', windowMs: 15 * 60 * 1000, max: 20, perUser: true,
  message: 'Too many attempts. Wait a moment and try again.',
});
