import type { Express } from 'express';
import { createHash } from 'crypto';

// Frontend on julkaisussa omassa osoitteessaan (staattinen sivusto, joka ei nukahda), ja tämä
// palvelin on pelkkä API. FRONTEND_URL kertoo frontendin osoitteen (useampi pilkulla eroteltuna).
// Ilman sitä frontend ja API ovat samassa osoitteessa (kehitys, paikallinen tuotantotila).
export function frontendOrigins(): string[] {
  return (process.env.FRONTEND_URL ?? '')
    .split(',')
    .map(url => url.trim())
    .filter(Boolean)
    .map(url => new URL(url).origin);
}

// Sähköpostilinkkien (palautus, vahvistus) osoite tulee aina palvelimen asetuksista. Pyynnön Origin- tai
// Host-otsakkeeseen ei luoteta: muuten hyökkääjä voisi pyytää linkin toisen tunnukselle omalla
// otsakkeellaan, jolloin uhrin sähköpostiin tulisi linkki hyökkääjän sivulle ja tunniste päätyisi hänelle.
export function appLinkOrigin(): string | null {
  const configured = process.env.APP_URL || frontendOrigins()[0];
  if (configured) return configured.replace(/\/+$/, '');
  return process.env.NODE_ENV === 'production' ? null : 'http://localhost:5173';
}

// Vanha osoite (ennen frontendin siirtoa peli oli tässä osoitteessa).
// Sivupyyntö saa pienen siirtosivun, joka ohjaa uuteen osoitteeseen samalle polulle ja vie
// kirjautumisen mukanaan osoitteen #-osassa (ei lähde palvelimille). Ohjaus menee aina
// kiinteään frontendin osoitteeseen, joten sivua ei voi käyttää ohjaamaan muualle.
// Pienet asetukset siirtyvät kirjautumisen mukana. Ilmoitusten ja kotinäyttövinkin asetuksia ei siirretä:
// ilmoitukset ja asennus ovat osoitekohtaisia, joten ne pitää tehdä uudessa osoitteessa uudelleen.
// Sama lista on frontendissä (src/constants/handoff.ts).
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
      // Profiilikuva on kuvadataa: se ei mahdu osoitteeseen, ja uusi osoite hakee sen profiilista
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
  } catch (e) { /* ei kirjautumista siirrettäväksi */ }
  location.replace(target + path + hash);
})();
</script>
</body>
</html>
`;
}

// Vanhan osoitteen service worker korvataan versiolla, joka tyhjentää välimuistin, poistaa itsensä
// ja lataa avoimet sivut uudelleen, jolloin ne päätyvät siirtosivulle eivätkä jää vanhaan versioon.
export const RETIRING_SERVICE_WORKER = `// BOWL on muuttanut: tämä service worker poistaa itsensä
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
  })());
});
`;

// Sivun omat inline-skripti ja -tyyli sallitaan tiivisteellä; mitään muuta ei saa ladata tai ajaa
function inlineHash(html: string, tag: 'script' | 'style'): string {
  // eslint-disable-next-line security/detect-non-literal-regexp -- tag on vakio 'script' tai 'style'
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
