import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startServer } from './helpers';

// Julkaisun asetelma: frontend omassa osoitteessaan, tämä palvelin on API ja vanha osoite
const FRONTEND = 'https://bowl.example';
process.env.FRONTEND_URL = FRONTEND;

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
afterAll(async () => {
  await close();
  delete process.env.FRONTEND_URL;
});

function preflight(path: string, origin: string) {
  return fetch(`${url}${path}`, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
  });
}

describe('CORS', () => {
  it('oma frontend saa kutsua rajapintaa', async () => {
    const res = await preflight('/api/games', FRONTEND);
    expect(res.headers.get('access-control-allow-origin')).toBe(FRONTEND);
  });

  it('vieras sivusto ei saa', async () => {
    const res = await preflight('/api/games', 'https://evil.example');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('sama rajaus koskee Socket.IO:ta', async () => {
    const handshake = (origin: string) => fetch(`${url}/socket.io/?EIO=4&transport=polling`, { headers: { Origin: origin } });
    expect((await handshake(FRONTEND)).headers.get('access-control-allow-origin')).toBe(FRONTEND);
    expect((await handshake('https://evil.example')).headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('vanha osoite', () => {
  async function runHandoffPage(path: string, storage: Record<string, string>) {
    const html = await (await fetch(`${url}${path}`)).text();
    // Sivu on oman palvelimen tuottama: skripti on ensimmäisen <script>-tagin ja viimeisen </script>-tagin välissä
    const start = html.indexOf('>', html.indexOf('<script')) + 1;
    const script = html.slice(start, html.lastIndexOf('</script>'));
    const store = { getItem: (k: string) => storage[k] ?? null };
    let target = '';
    const location = { pathname: path.split('?')[0], search: path.includes('?') ? `?${path.split('?')[1]}` : '', replace: (to: string) => { target = to; } };
    new Function('location', 'localStorage', 'sessionStorage', script)(location, store, { getItem: () => null });
    return { html, target };
  }

  // Sama purku kuin frontendissä (src/constants/handoff.ts)
  function decode(fragment: string) {
    const b64 = fragment.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0))));
  }

  it('sivu ohjaa frontendiin samalle polulle ja vie kirjautumisen mukana', async () => {
    const user = { id: 7, username: 'Äijä_ö', avatarEmoji: '😎' };
    const { html, target } = await runHandoffPage('/room/ABCD?x=1', {
      token: 'jwt.token.here',
      user: JSON.stringify({ ...user, avatarImage: `data:image/webp;base64,${'A'.repeat(50_000)}` }),
      'bowl-theme': 'light',
      'bowl-push-prompted': '1',
      'kpsl-install-dismissed': '1',
    });
    expect(html).toContain('BOWL on muuttanut');
    const [address, fragment] = target.split('#handoff=');
    expect(address).toBe(`${FRONTEND}/room/ABCD?x=1`);
    // Profiilikuva jää pois (ei mahdu osoitteeseen), ilmoitus- ja asennusasetukset eivät siirry
    expect(decode(fragment!)).toEqual({ token: 'jwt.token.here', user, prefs: { 'bowl-theme': 'light' } });
  });

  it('ilman kirjautumista ohjaus menee ilman siirtoa', async () => {
    const { target } = await runHandoffPage('/lippu', {});
    expect(target).toBe(`${FRONTEND}/lippu`);
  });

  it('vanha service worker korvataan itsensä poistavalla', async () => {
    const res = await fetch(`${url}/sw.js`);
    expect(res.headers.get('content-type')).toContain('javascript');
    expect(await res.text()).toContain('registration.unregister()');
  });

  it('rajapinta toimii edelleen samassa osoitteessa', async () => {
    const res = await fetch(`${url}/api/flags/img/olematon`);
    expect(res.status).toBe(404);
  });
});
