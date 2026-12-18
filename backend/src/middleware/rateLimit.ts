import { Request, Response, NextFunction } from 'express';

// Asiakkaan IP rajoitusta varten. Render on Cloudflaren takana: Cloudflare kirjoittaa oikean
// osoitteen CF-Connecting-IP-otsakkeeseen ja korvaa asiakkaan itse lähettämän arvon, joten sitä ei
// voi väärentää. X-Forwarded-For-ketjuun asiakas voi sen sijaan lisätä omia osoitteitaan.
// Otsakkeeseen luotetaan vain julkaistussa versiossa (paikallisesti kuka tahansa voisi asettaa sen).
export function clientIp(req: Request): string {
  const cf = req.get('cf-connecting-ip');
  if (process.env.NODE_ENV === 'production' && cf && cf.length <= 64) return cf;
  return req.ip ?? 'unknown';
}

// Yksinkertainen muistissa pidettävä pyyntörajoitin (esim. salasanojen arvailun estoon).
// Riittää yhdelle palvelinprosessille; laskurit nollautuvat palvelimen käynnistyessä.
export function rateLimit({ windowMs, max, message }: { windowMs: number; max: number; message: string }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = clientIp(req);
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    // Siivotaan vanhentuneet merkinnät silloin tällöin, ettei muisti kasva
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }

    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ error: message });
    }
    next();
  };
}
