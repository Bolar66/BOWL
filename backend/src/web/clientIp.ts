import type { Request } from 'express';

// The client's IP address for rate limiting. Render is behind Cloudflare: Cloudflare writes the real address
// to the CF-Connecting-IP header and replaces any value sent by the client, so it cannot be forged. A client
// can, however, add addresses of its own to the X-Forwarded-For chain. The header is trusted only in
// production (locally anyone could set it).
export function clientIp(req: Request): string {
  const cf = req.get('cf-connecting-ip');
  if (process.env.NODE_ENV === 'production' && cf && cf.length <= 64) return cf;
  return req.ip ?? 'unknown';
}
