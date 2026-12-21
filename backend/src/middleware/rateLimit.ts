import { rateLimit as expressRateLimit, ipKeyGenerator } from 'express-rate-limit';
import type { AuthRequest } from './auth';
import { clientIp } from '../web/clientIp';
import { securityEvent } from '../security/events';

// Pyyntöjen rajoitus. Toteutus on yleisesti käytetty express-rate-limit-kirjasto (ei omaa
// tietoturvakoodia); tässä vain yhteiset asetukset ja suomenkieliset viestit.
// Laskurit ovat muistissa: riittää yhdelle palvelinprosessille, nollautuu käynnistyksessä.

export { clientIp } from '../web/clientIp';

interface LimitOptions {
  windowMs: number;
  max: number;
  message: string;
  // Lokissa näkyvä rajan nimi (esim. 'auth'), jotta ylitykset voi erottaa toisistaan
  name: string;
  // Laskuri käyttäjää kohden (kirjautumisen jälkeen) eikä IP:tä kohden
  perUser?: boolean;
}

export function rateLimit({ windowMs, max, message, name, perUser = false }: LimitOptions) {
  return expressRateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // IPv6-osoitteet ryhmitellään aliverkoittain (ipKeyGenerator), ettei rajaa kierretä vaihtamalla osoitetta
    keyGenerator: (req: AuthRequest) => (perUser && req.userId ? `user:${req.userId}` : ipKeyGenerator(clientIp(req))),
    handler: (req: AuthRequest, res) => {
      securityEvent('rate_limited', { req, userId: req.userId ?? null, details: { limit: name, path: req.path } });
      res.status(429).json({ error: message });
    },
  });
}

// Koko rajapinnan yleinen katto: tavallinen käyttö jää reilusti alle, skriptattu tulvitus ei
export const apiLimit = rateLimit({ name: 'api', windowMs: 60 * 1000, max: 300, message: 'Liikaa pyyntöjä — odota hetki' });

// Salasanaa vahvistavat toiminnot (salasanan ja sähköpostin vaihto, tilin poisto): estää salasanan
// arvailun varastetulla kirjautumistunnisteella
export const sensitiveLimit = rateLimit({
  name: 'sensitive', windowMs: 15 * 60 * 1000, max: 20, perUser: true,
  message: 'Liikaa yrityksiä — odota hetki ja yritä uudelleen',
});
