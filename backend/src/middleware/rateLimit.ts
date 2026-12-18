import type { Request } from 'express';
import { rateLimit as expressRateLimit, ipKeyGenerator } from 'express-rate-limit';
import type { AuthRequest } from './auth';

// Pyyntöjen rajoitus. Toteutus on yleisesti käytetty express-rate-limit-kirjasto (ei omaa
// tietoturvakoodia); tässä vain yhteiset asetukset ja suomenkieliset viestit.
// Laskurit ovat muistissa: riittää yhdelle palvelinprosessille, nollautuu käynnistyksessä.

// Asiakkaan IP rajoitusta varten. Render on Cloudflaren takana: Cloudflare kirjoittaa oikean
// osoitteen CF-Connecting-IP-otsakkeeseen ja korvaa asiakkaan itse lähettämän arvon, joten sitä ei
// voi väärentää. X-Forwarded-For-ketjuun asiakas voi sen sijaan lisätä omia osoitteitaan.
// Otsakkeeseen luotetaan vain julkaistussa versiossa (paikallisesti kuka tahansa voisi asettaa sen).
export function clientIp(req: Request): string {
  const cf = req.get('cf-connecting-ip');
  if (process.env.NODE_ENV === 'production' && cf && cf.length <= 64) return cf;
  return req.ip ?? 'unknown';
}

interface LimitOptions {
  windowMs: number;
  max: number;
  message: string;
  // Laskuri käyttäjää kohden (kirjautumisen jälkeen) eikä IP:tä kohden
  perUser?: boolean;
}

export function rateLimit({ windowMs, max, message, perUser = false }: LimitOptions) {
  return expressRateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // IPv6-osoitteet ryhmitellään aliverkoittain (ipKeyGenerator), ettei rajaa kierretä vaihtamalla osoitetta
    keyGenerator: (req: AuthRequest) => (perUser && req.userId ? `user:${req.userId}` : ipKeyGenerator(clientIp(req))),
    handler: (_req, res) => { res.status(429).json({ error: message }); },
  });
}

// Koko rajapinnan yleinen katto: tavallinen käyttö jää reilusti alle, skriptattu tulvitus ei
export const apiLimit = rateLimit({ windowMs: 60 * 1000, max: 300, message: 'Liikaa pyyntöjä — odota hetki' });

// Salasanaa vahvistavat toiminnot (salasanan ja sähköpostin vaihto, tilin poisto): estää salasanan
// arvailun varastetulla kirjautumistunnisteella
export const sensitiveLimit = rateLimit({
  windowMs: 15 * 60 * 1000, max: 20, perUser: true,
  message: 'Liikaa yrityksiä — odota hetki ja yritä uudelleen',
});
