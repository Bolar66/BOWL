import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { startServer, tokenFor } from './helpers';
import { defaultQuery, poolMock, tokenVersions } from './mocks';
import { clearTokenVersionCache } from '../../src/auth/tokens';

// Tietoturvatestit: tunnistus, oikeudet, syötteiden rajaus ja hyökkäysskenaariot.
// Tietokanta on korvike (mocks.ts); jokainen testi kertoo, mitä "tietokannassa" on.

const FRONTEND = 'https://bowl.example';
process.env.FRONTEND_URL = FRONTEND;

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));
const mailer = vi.hoisted(() => ({ sendMail: vi.fn(async (_to: string, _subject: string, _text: string) => {}) }));
vi.mock('../../src/utils/mailer', () => mailer);

const PASSWORD = 'oikea-salasana';
const HASH = bcrypt.hashSync(PASSWORD, 4);

// Käyttäjä 7 "tietokannassa": tunnuksellinen, sähköposti asetettu
const user7 = () => ({
  id: 7, username: 'Ville', password_hash: HASH, token_version: tokenVersions.get(7) ?? 0, email: 'ville@example.com',
  avatar_emoji: null, avatar_color: null, avatar_image: null, friend_code: 'ABC234', bio: null, banner_image: null, created_at: new Date(),
});

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
afterAll(async () => {
  await close();
  delete process.env.FRONTEND_URL;
});
beforeEach(() => {
  tokenVersions.clear();
  clearTokenVersionCache();
  mailer.sendMail.mockClear();
  poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
    const versionLookup = /SELECT token_version FROM users/i.test(sql);
    if (!versionLookup && /FROM users WHERE id = \$1/i.test(sql) && params[0] === 7) return { rows: [user7()], rowCount: 1 };
    return defaultQuery(sql, params);
  });
});

const api = (path: string, init: RequestInit & { token?: string; json?: unknown } = {}) =>
  fetch(`${url}${path}`, {
    ...init,
    headers: {
      ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      ...init.headers,
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });

describe('kirjautumistunnisteet (JWT)', () => {
  it('kelvollinen tunniste hyväksytään', async () => {
    expect((await api('/api/profile/me', { token: tokenFor(7, 'Ville') })).status).toBe(200);
  });

  it('väärällä avaimella allekirjoitettu tunniste hylätään', async () => {
    const forged = jwt.sign({ userId: 7, username: 'Ville', tv: 0 }, 'arvattu-avain');
    expect((await api('/api/profile/me', { token: forged })).status).toBe(401);
  });

  it('allekirjoittamaton tunniste (alg: none) hylätään', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ userId: 7, username: 'Ville', tv: 0 })).toString('base64url');
    expect((await api('/api/profile/me', { token: `${header}.${payload}.` })).status).toBe(401);
  });

  it('vanhentunut tunniste hylätään', async () => {
    const expired = jwt.sign({ userId: 7, username: 'Ville', tv: 0, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET!);
    expect((await api('/api/profile/me', { token: expired })).status).toBe(401);
  });

  it('salasanan vaihto mitätöi vanhat tunnisteet ja antaa uuden', async () => {
    const old = tokenFor(7, 'Ville');
    const res = await api('/api/profile/password', { method: 'POST', token: old, json: { password: 'uusi-salasana', currentPassword: PASSWORD } });
    expect(res.status).toBe(200);
    const { token } = await res.json() as { token: string };
    expect((await api('/api/profile/me', { token: old })).status).toBe(401);
    expect((await api('/api/profile/me', { token })).status).toBe(200);
  });

  it('poistetun käyttäjän tunniste ei kelpaa', async () => {
    tokenVersions.set(7, null);
    expect((await api('/api/profile/me', { token: tokenFor(7, 'Ville') })).status).toBe(401);
  });

  it('mitätöidyllä tunnisteella ei saa reaaliaikayhteyttä', async () => {
    tokenVersions.set(7, 3);
    const socket = connect(`${url}/presence`, { auth: { token: tokenFor(7, 'Ville', 2) }, transports: ['websocket'], forceNew: true, reconnection: false });
    const error = await new Promise<Error>(resolve => socket.once('connect_error', resolve));
    socket.disconnect();
    expect(error.message).toBe('Virheellinen token');
  });

  it('mitätöinti katkaisee jo avoimen yhteyden', async () => {
    const socket = connect(`${url}/presence`, { auth: { token: tokenFor(7, 'Ville') }, transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise<void>(resolve => socket.once('connect', () => resolve()));
    const disconnected = new Promise<string>(resolve => socket.once('disconnect', resolve));
    await api('/api/profile/password', { method: 'POST', token: tokenFor(7, 'Ville'), json: { password: 'uusi-salasana', currentPassword: PASSWORD } });
    expect(await disconnected).toBe('io server disconnect');
  });
});

describe('tilin kaappauksen esto', () => {
  it('sähköpostia ei voi vaihtaa ilman nykyistä salasanaa', async () => {
    const res = await api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email: 'hyokkaaja@example.com' } });
    expect(res.status).toBe(403);
    expect(poolMock.query.mock.calls.some(([sql]) => /UPDATE users SET .*email/i.test(sql as string))).toBe(false);
  });

  it('väärä salasana ei kelpaa, oikea kelpaa', async () => {
    const change = (currentPassword: string) => api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email: 'uusi@example.com', currentPassword } });
    expect((await change('arvaus')).status).toBe(403);
    expect((await change(PASSWORD)).status).toBe(200);
  });

  it('muut profiilin muutokset eivät vaadi salasanaa', async () => {
    const res = await api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email: 'ville@example.com', bio: 'moi' } });
    expect(res.status).toBe(200);
  });

  it('tiliä ei voi poistaa ilman salasanaa', async () => {
    const res = await api('/api/profile/me', { method: 'DELETE', token: tokenFor(7, 'Ville'), json: {} });
    expect(res.status).toBe(403);
    expect(poolMock.query.mock.calls.some(([sql]) => /DELETE FROM users/i.test(sql as string))).toBe(false);
  });

  it('palautuslinkki osoittaa aina omaan sivustoon, vaikka pyyntö väittäisi muuta', async () => {
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE email IS NOT NULL/i.test(sql) ? { rows: [user7()], rowCount: 1 } : defaultQuery(sql, params));
    const res = await api('/api/auth/forgot', {
      method: 'POST', json: { identifier: 'Ville' },
      headers: { Origin: 'https://evil.example', 'X-Forwarded-Host': 'evil.example' },
    });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(mailer.sendMail).toHaveBeenCalled());
    const text = mailer.sendMail.mock.calls[0]![2];
    expect(text).toContain(`${FRONTEND}/palauta?token=`);
    expect(text).not.toContain('evil.example');
  });

  it('palautuspyynnön vastaus on sama, oli tunnusta tai ei', async () => {
    const unknown = await (await api('/api/auth/forgot', { method: 'POST', json: { identifier: 'eiole' } })).json();
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE email IS NOT NULL/i.test(sql) ? { rows: [user7()], rowCount: 1 } : defaultQuery(sql, params));
    const known = await (await api('/api/auth/forgot', { method: 'POST', json: { identifier: 'Ville' } })).json();
    expect(known).toEqual(unknown);
  });

  it('palautuslinkki toimii vain kerran ja kirjaa kaikki laitteet ulos', async () => {
    let used = false;
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      // Tunniste merkitään käytetyksi samassa kyselyssä, jossa se tarkistetaan (ei kilpatilannetta)
      if (/UPDATE password_resets SET used_at = now\(\)\s+WHERE token_hash/i.test(sql)) {
        if (used) return { rows: [], rowCount: 0 };
        used = true;
        return { rows: [{ user_id: 7 }], rowCount: 1 };
      }
      return defaultQuery(sql, params);
    });
    const old = tokenFor(7, 'Ville');
    const reset = () => api('/api/auth/reset', { method: 'POST', json: { token: 'a'.repeat(64), password: 'uusi-salasana' } });
    const [first, second] = await Promise.all([reset(), reset()]);
    expect([first.status, second.status].sort()).toEqual([200, 400]);
    expect((await api('/api/profile/me', { token: old })).status).toBe(401);
  });
});

describe('kirjautumisen arvailu', () => {
  it('tunnus lukittuu hetkeksi liian monen väärän salasanan jälkeen', async () => {
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE username = \$1/i.test(sql) ? { rows: [{ ...user7(), username: 'Arvattava' }], rowCount: 1 } : defaultQuery(sql, params));
    const login = (password: string) => api('/api/auth/login', { method: 'POST', json: { username: 'Arvattava', password } });
    for (let i = 0; i < 10; i++) expect((await login(`arvaus-${i}`)).status).toBe(401);
    // Lukossa myös oikealla salasanalla: arvaaja ei saa tietää osuneensa
    expect((await login(PASSWORD)).status).toBe(429);
  });
});

describe('salasanan arvailu varastetulla tunnisteella', () => {
  it('salasanaa vahvistavia yrityksiä rajoitetaan käyttäjää kohden', async () => {
    // Oma käyttäjä (17), ettei muiden testien yritykset kuluta samaa kiintiötä
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      !/SELECT token_version/i.test(sql) && /FROM users WHERE id = \$1/i.test(sql) && params[0] === 17
        ? { rows: [{ ...user7(), id: 17 }], rowCount: 1 }
        : defaultQuery(sql, params));
    const token = tokenFor(17, 'Arvattava');
    const attempt = (i: number) => api('/api/profile/me', { method: 'DELETE', token, json: { currentPassword: `arvaus-${i}` } });
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await attempt(i)).status);
    expect(statuses.slice(0, 20).every(s => s === 403)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});

describe('syötteiden rajaus', () => {
  it('push-tilaus hyväksyy vain selainvalmistajien ilmoituspalvelut (SSRF-esto)', async () => {
    const subscribe = (endpoint: string) => api('/api/push/subscribe', {
      method: 'POST', token: tokenFor(7, 'Ville'), json: { subscription: { endpoint, keys: { p256dh: 'x', auth: 'y' } } },
    });
    expect((await subscribe('https://fcm.googleapis.com/fcm/send/abc')).status).toBe(200);
    for (const evil of [
      'https://169.254.169.254/latest/meta-data',
      'https://localhost/admin',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evil.example/?fcm.googleapis.com',
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/x',
    ]) {
      expect((await subscribe(evil)).status, evil).toBe(400);
    }
  });

  it('nimimerkissä ei voi sekoittaa kirjoitusjärjestelmiä (esiintyminen toisena)', async () => {
    const res = await api('/api/auth/guest', { method: 'POST', json: { username: 'Vіlle' } }); // kyrillinen і
    expect(res.status).toBe(400);
  });

  it('liian suuri pyyntö hylätään ennen käsittelyä', async () => {
    const res = await api('/api/feedback', { method: 'POST', token: tokenFor(7, 'Ville'), json: { category: 'bug', message: 'x'.repeat(20_000) } });
    expect(res.status).toBe(413);
  });

  it('liian suuri käyttäjätunniste ei kaada kyselyä', async () => {
    const res = await api('/api/friends/99999999999/profile', { token: tokenFor(7, 'Ville') });
    expect(res.status).toBe(400);
  });
});

describe('oikeudet', () => {
  it('vieraan pelaajan profiili ei näy muille kuin kavereille', async () => {
    const res = await api('/api/friends/8/profile', { token: tokenFor(7, 'Ville') });
    expect(res.status).toBe(403);
  });

  it('ilman kirjautumista rajapinta ei vastaa', async () => {
    for (const path of ['/api/profile/me', '/api/friends', '/api/flags/records?level=easy&count=10']) {
      expect((await api(path)).status, path).toBe(401);
    }
  });
});

describe('tietoturvaotsakkeet', () => {
  it('rajapinnan vastauksiin ei voi upottaa eikä ajaa skriptejä', async () => {
    const res = await api('/api/health');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-powered-by')).toBeNull();
  });

  it('vanhan osoitteen siirtosivu sallii vain oman skriptinsä', async () => {
    const csp = (await api('/pelit')).headers.get('content-security-policy') ?? '';
    expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).not.toContain('unsafe-inline');
  });
});
