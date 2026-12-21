import pino from 'pino';
import { pinoHttp } from 'pino-http';
import type { IncomingMessage, ServerResponse } from 'http';

// Rakenteellinen lokitus: jokainen rivi on JSON-olio (aika, taso, viesti ja kentät), joten
// Renderin lokinäkymästä voi suodattaa esim. kaikki virheet tai yhden tapahtumatyypin.
// Testeissä loki on hiljaa, jottei testitulostus hukku lokiriveihin.

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.VITEST ? 'silent' : 'info'),
  base: undefined, // ei pid/hostname-kenttiä: yksi prosessi yhdessä palvelussa
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
  // Varmuuden vuoksi: näitä ei koskaan kirjoiteta lokiin, vaikka ne päätyisivät lokiolioon
  redact: {
    paths: ['password', 'currentPassword', 'token', 'authorization', '*.password', '*.currentPassword', '*.token', '*.authorization'],
    censor: '[poistettu]',
  },
});

// Pyyntöloki: metodi, polku ilman kyselyosaa, tila ja kesto. Otsakkeita ja runkoa ei kirjata,
// koska niissä on kirjautumistunnisteita ja salasanoja.
export const requestLogger = pinoHttp({
  logger,
  // Terveystarkistus ja lippukuvat (kymmeniä per peli) jätetään pois: pelkkää kohinaa
  autoLogging: { ignore: (req: IncomingMessage) => /^\/api\/(health|flags\/img\/)/.test(req.url ?? '') },
  customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) =>
    err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
  serializers: {
    req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split('?')[0] }),
    res: (res: { statusCode: number }) => ({ status: res.statusCode }),
  },
  customSuccessMessage: () => 'pyyntö',
  customErrorMessage: () => 'pyyntö epäonnistui',
});
