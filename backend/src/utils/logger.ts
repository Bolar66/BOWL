import pino from 'pino';
import { pinoHttp } from 'pino-http';
import type { IncomingMessage, ServerResponse } from 'http';

// Structured logging: every line is a JSON object (time, level, message and fields), so Render's log view can
// be filtered for e.g. all errors or one type of event. The log is silent in tests, so that the test output
// is not buried in log lines.

// Every error in the log is also counted (index.ts connects this to monitoring/alerts.ts)
let onError: (() => void) | null = null;
export function watchErrors(listener: () => void) {
  onError = listener;
}

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.VITEST ? 'silent' : 'info'),
  base: undefined, // no pid/hostname fields: one process in one service
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
  hooks: {
    logMethod(args, method, level) {
      if (level >= pino.levels.values.error!) onError?.();
      method.apply(this, args);
    },
  },
  // To be safe: these are never written to the log, even if they end up in a logged object
  redact: {
    paths: ['password', 'currentPassword', 'token', 'authorization', '*.password', '*.currentPassword', '*.token', '*.authorization'],
    censor: '[poistettu]',
  },
});

// Request log: method, path without the query string, status and duration. Headers and body are not logged,
// because they contain login tokens and passwords.
export const requestLogger = pinoHttp({
  logger,
  // The health check and flag images (dozens per game) are left out: only noise
  autoLogging: { ignore: (req: IncomingMessage) => /^\/api\/(health|flags\/img\/)/.test(req.url ?? '') },
  customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) =>
    err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
  serializers: {
    req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split('?')[0] }),
    res: (res: { statusCode: number }) => ({ status: res.statusCode }),
  },
  customSuccessMessage: () => 'request',
  customErrorMessage: () => 'request failed',
});
