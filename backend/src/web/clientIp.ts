import type { Request } from 'express';

// Asiakkaan IP rajoitusta varten. Render on Cloudflaren takana: Cloudflare kirjoittaa oikean
// osoitteen CF-Connecting-IP-otsakkeeseen ja korvaa asiakkaan itse lähettämän arvon, joten sitä ei
// voi väärentää. X-Forwarded-For-ketjuun asiakas voi sen sijaan lisätä omia osoitteitaan.
// Otsakkeeseen luotetaan vain julkaistussa versiossa (paikallisesti kuka tahansa voisi asettaa sen).
export function clientIp(req: Request): string {
  const cf = req.get('cf-connecting-ip');
  if (process.env.NODE_ENV === 'production' && cf && cf.length <= 64) return cf;
  return req.ip ?? 'unknown';
}
