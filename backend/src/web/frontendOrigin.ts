import type { Express } from 'express';
import { createHash } from 'crypto';

// In production the frontend has its own address (a static site that never sleeps) and this server is only
// the API. FRONTEND_URL tells the frontend's address (several separated by commas). Without it the frontend
// and the API share one address (development, a local production build).
export function frontendOrigins(): string[] {
  return (process.env.FRONTEND_URL ?? '')
    .split(',')
    .map(url => url.trim())
    .filter(Boolean)
    .map(url => new URL(url).origin);
}

// The address in e-mail links (reset, verification) always comes from the server's settings. The Origin and
// Host headers of a request are not trusted: otherwise an attacker could request a link for someone else's
// account with a header of their own, the victim would get a link to the attacker's site, and the token would
// end up there.
export function appLinkOrigin(): string | null {
  const configured = process.env.APP_URL || frontendOrigins()[0];
  if (configured) return configured.replace(/\/+$/, '');
  return process.env.NODE_ENV === 'production' ? null : 'http://localhost:5173';
}

// The old address (the game was here before the frontend moved). A page request gets a small handoff page,
// which redirects to the same path at the new address and carries the login in the # part of the URL (never
// sent to servers). The redirect always goes to the fixed frontend address, so the page cannot be used to
// redirect elsewhere. Small preferences move along with the login. The settings for notifications and the
// home screen hint do not move: notifications and installs belong to one address, so they have to be done
// again at the new one. The same list is in the frontend (src/constants/handoff.ts).
export const HANDOFF_PREF_KEYS = ['bowl-theme', 'kpsl-audio', 'bowl-whats-new', 'bowl-flag-solo-settings'];

export function handoffPage(frontendOrigin: string): string {
  const target = JSON.stringify(frontendOrigin).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="fi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>BOWL on muuttanut</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0B0B0C;color:#f4f4f5;font:16px system-ui,sans-serif;text-align:center}a{color:#D4FF3A}</style>
</head>
<body>
<p>BOWL on muuttanut uuteen osoitteeseen…<br><a id="go" href="${frontendOrigin}/">Siirry BOWLiin</a></p>
<script>
(function () {
  var target = ${target};
  var PREF_KEYS = ${JSON.stringify(HANDOFF_PREF_KEYS)};
  var path = location.pathname + location.search;
  var hash = '';
  try {
    var token = sessionStorage.getItem('token') || localStorage.getItem('token');
    var user = sessionStorage.getItem('user') || localStorage.getItem('user');
    if (token && user) {
      var u = JSON.parse(user);
      // The profile picture is image data: it does not fit in the address, and the new address gets it from the profile
      if (typeof u.avatarImage === 'string' && u.avatarImage.length > 500) delete u.avatarImage;
      var prefs = {};
      for (var k = 0; k < PREF_KEYS.length; k++) {
        var v = localStorage.getItem(PREF_KEYS[k]);
        if (v !== null && v.length <= 2000) prefs[PREF_KEYS[k]] = v;
      }
      var json = JSON.stringify({ token: token, user: u, prefs: prefs });
      var bytes = new TextEncoder().encode(json);
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      hash = '#handoff=' + btoa(bin).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
    }
  } catch (e) { /* no login to move */ }
  location.replace(target + path + hash);
})();
</script>
</body>
</html>
`;
}

// The old address's service worker is replaced with a version that empties the cache, removes itself and
// reloads open pages, which then end up on the handoff page instead of staying in the old version.
export const RETIRING_SERVICE_WORKER = `// BOWL has moved: this service worker removes itself
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
  })());
});
`;

// The page's own inline script and style are allowed by hash; nothing else may be loaded or run
function inlineHash(html: string, tag: 'script' | 'style'): string {
  // eslint-disable-next-line security/detect-non-literal-regexp -- tag is the constant 'script' or 'style'
  const content = html.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? '';
  return `'sha256-${createHash('sha256').update(content).digest('base64')}'`;
}

export function serveLegacyOrigin(app: Express, frontendOrigin: string) {
  const page = handoffPage(frontendOrigin);
  const pageCsp = [
    "default-src 'none'",
    `script-src ${inlineHash(page, 'script')}`,
    `style-src ${inlineHash(page, 'style')}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  app.get('/sw.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/javascript').send(RETIRING_SERVICE_WORKER);
  });
  app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Content-Security-Policy', pageCsp);
    res.type('html').send(page);
  });
}
