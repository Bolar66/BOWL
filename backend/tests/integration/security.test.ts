import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { startServer, tokenFor } from './helpers';
import { countedUsage, defaultQuery, poolMock, tokenVersions } from './mocks';
import { clearTokenVersionCache } from '../../src/auth/tokens';
import { clearEmailCooldowns } from '../../src/auth/emailVerification';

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
  clearEmailCooldowns();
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

  it('tunniste kelpaa 7 päivää ja uusitaan voimassa olevalla tunnisteella', async () => {
    const res = await api('/api/auth/refresh', { method: 'POST', token: tokenFor(7, 'Ville') });
    expect(res.status).toBe(200);
    const { token } = await res.json() as { token: string };
    const claims = jwt.decode(token) as { iat: number; exp: number; userId: number };
    expect(claims.userId).toBe(7);
    expect(claims.exp - claims.iat).toBe(7 * 24 * 60 * 60);
    expect((await api('/api/profile/me', { token })).status).toBe(200);
  });

  it('vanhentunutta tai mitätöityä tunnistetta ei voi uusia', async () => {
    const expired = jwt.sign({ userId: 7, username: 'Ville', tv: 0, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET!);
    expect((await api('/api/auth/refresh', { method: 'POST', token: expired })).status).toBe(401);
    tokenVersions.set(7, 1); // salasana vaihdettu toisella laitteella
    expect((await api('/api/auth/refresh', { method: 'POST', token: tokenFor(7, 'Ville') })).status).toBe(401);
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

describe('sähköpostin vahvistus', () => {
  // "Tietokanta", jossa osoite taken@example.com kuuluu jo toiselle tunnukselle
  const withTakenAddress = () => poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (/FROM users WHERE LOWER\(email\) = \$1/i.test(sql)) {
      return params[0] === 'taken@example.com' ? { rows: [{ id: 99 }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (!/SELECT token_version FROM users/i.test(sql) && /FROM users WHERE id = \$1/i.test(sql) && params[0] === 7) return { rows: [user7()], rowCount: 1 };
    return defaultQuery(sql, params);
  });
  const register = (email: string, username: string) =>
    api('/api/auth/register', { method: 'POST', json: { username, password: 'pitka-salasana', email } });
  const mailTo = (address: string) => mailer.sendMail.mock.calls.filter(([to]) => to === address);

  it('rekisteröinti ei paljasta, onko sähköposti jo toisen käytössä', async () => {
    withTakenAddress();
    const free = await register('vapaa@example.com', 'Uusi1');
    const taken = await register('taken@example.com', 'Uusi2');
    expect(free.status).toBe(201);
    expect(taken.status).toBe(201);
    const pending = async (res: Response) => ((await res.json()) as { emailPending: boolean }).emailPending;
    expect(await pending(taken)).toBe(true);
    expect(await pending(free)).toBe(true);
    // Osoite ei tallennu tunnukseen ennen vahvistusta
    expect(poolMock.query.mock.calls.some(([sql]) => /INSERT INTO users \([^)]*email/i.test(sql as string))).toBe(false);
  });

  it('vapaaseen osoitteeseen lähtee vahvistuslinkki, varattuun vain ilmoitus ilman linkkiä', async () => {
    withTakenAddress();
    await register('vapaa@example.com', 'Uusi1');
    clearEmailCooldowns(); // korvike antaa molemmille saman käyttäjä-id:n
    await register('taken@example.com', 'Uusi2');
    await vi.waitFor(() => expect(mailer.sendMail).toHaveBeenCalledTimes(2));
    expect(mailTo('vapaa@example.com')[0]![2]).toContain(`${FRONTEND}/vahvista?token=`);
    expect(mailTo('taken@example.com')[0]![2]).not.toContain('token=');
  });

  it('profiilin uusi osoite odottaa vahvistusta, ja vastaus on sama, oli osoite varattu tai ei', async () => {
    withTakenAddress();
    const change = (email: string) => api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email, currentPassword: PASSWORD } });
    const free = await change('vapaa@example.com');
    clearEmailCooldowns();
    const taken = await change('taken@example.com');
    expect(free.status).toBe(200);
    expect(taken.status).toBe(200);
    expect(poolMock.query.mock.calls.some(([sql]) => /UPDATE users SET .*email/i.test(sql as string))).toBe(false);
    const inserts = poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO email_verifications/i.test(sql as string));
    expect(inserts.map(([, params]) => (params as unknown[])[1])).toEqual(['vapaa@example.com', 'taken@example.com']);
  });

  it('vahvistuslinkki toimii vain kerran ja ottaa osoitteen käyttöön', async () => {
    let used = false;
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (/DELETE FROM email_verifications WHERE token_hash/i.test(sql)) {
        if (used) return { rows: [], rowCount: 0 };
        used = true;
        return { rows: [{ user_id: 7, email: 'vapaa@example.com' }], rowCount: 1 };
      }
      return defaultQuery(sql, params);
    });
    const verify = () => api('/api/auth/verify-email', { method: 'POST', json: { token: 'b'.repeat(64) } });
    const [first, second] = await Promise.all([verify(), verify()]);
    expect([first.status, second.status].sort()).toEqual([200, 400]);
    const updates = poolMock.query.mock.calls.filter(([sql]) => /UPDATE users SET email = \$1 WHERE id = \$2/i.test(sql as string));
    expect(updates.map(([, params]) => params)).toEqual([['vapaa@example.com', 7]]);
  });

  it('sama käyttäjä voi lähettää vain yhden viestin minuutissa (postilaatikon täyttämisen esto)', async () => {
    withTakenAddress();
    const change = (email: string) => api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email, currentPassword: PASSWORD } });
    for (const email of ['a@example.com', 'b@example.com', 'c@example.com']) expect((await change(email)).status).toBe(200);
    await vi.waitFor(() => expect(mailer.sendMail).toHaveBeenCalled());
    expect(mailer.sendMail).toHaveBeenCalledTimes(1);
  });

  it('virheellinen vahvistuslinkki hylätään kysymättä tietokannalta', async () => {
    const res = await api('/api/auth/verify-email', { method: 'POST', json: { token: "x' OR 1=1 --" } });
    expect(res.status).toBe(400);
    expect(poolMock.query.mock.calls.some(([sql]) => /email_verifications/i.test(sql as string))).toBe(false);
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

// Tallennetut tietoturvatapahtumat (INSERT INTO security_events) kyselykorvikkeen kutsuista
type StoredEvent = { event: string; userId: number | null; username: string | null; ipHash: string | null; details: Record<string, unknown> | null };
function storedEvents(): StoredEvent[] {
  return poolMock.query.mock.calls
    .filter(([sql]) => /INSERT INTO security_events/i.test(sql as string))
    .map(([, params]) => {
      const [event, userId, username, ipHash, details] = params as [string, number | null, string | null, string | null, string | null];
      return { event, userId, username, ipHash, details: details ? JSON.parse(details) : null };
    });
}

describe('tietoturvatapahtumien loki', () => {
  beforeEach(() => { poolMock.query.mockClear(); });

  it('väärä salasana ja lukitus kirjataan; IP vain tiivisteenä, salasanaa ei koskaan', async () => {
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE username = \$1/i.test(sql) ? { rows: [{ ...user7(), id: 27, username: 'Lokitettava' }], rowCount: 1 } : defaultQuery(sql, params));
    // Oma testiosoite (dokumentaatiokäyttöön varattu), ettei IP-kohtainen raja jaa kiintiötä muiden testien kanssa
    const headers = { 'X-Forwarded-For': '203.0.113.7' };
    const login = (password: string) => api('/api/auth/login', { method: 'POST', headers, json: { username: 'Lokitettava', password } });
    for (let i = 0; i < 10; i++) await login(`salainen-arvaus-${i}`);
    await new Promise(r => setTimeout(r, 20));

    const events = storedEvents();
    const failed = events.filter(e => e.event === 'login_failed');
    expect(failed).toHaveLength(10);
    expect(failed[0]).toMatchObject({ userId: 27, username: 'Lokitettava', details: { reason: 'wrong_password' } });
    expect(events.filter(e => e.event === 'login_locked')).toHaveLength(1);
    // IP-tiiviste: 64 heksamerkkiä, sama joka kerta, ei itse osoitetta
    expect(failed[0]!.ipHash).toMatch(/^[a-f0-9]{64}$/);
    expect(new Set(failed.map(e => e.ipHash)).size).toBe(1);
    const allParams = JSON.stringify(poolMock.query.mock.calls.filter(([sql]) => /security_events/i.test(sql as string)));
    expect(allParams).not.toContain('salainen-arvaus');
    expect(allParams).not.toContain('203.0.113.7');
  });

  it('tuntematon tunnus kirjataan ilman syötettyä nimeä (se voi olla vahingossa kirjoitettu salasana)', async () => {
    await api('/api/auth/login', { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.8' }, json: { username: 'Salasana123vahingossa', password: 'x' } });
    await new Promise(r => setTimeout(r, 20));
    const [event] = storedEvents();
    expect(event).toMatchObject({ event: 'login_failed', userId: null, username: null, details: { reason: 'unknown_user' } });
  });

  it('väärä nykyinen salasana arkaluonteisessa toiminnossa kirjataan', async () => {
    const res = await api('/api/profile/me', { method: 'DELETE', token: tokenFor(7, 'Ville'), json: { currentPassword: 'väärä' } });
    expect(res.status).toBe(403);
    await new Promise(r => setTimeout(r, 20));
    expect(storedEvents()).toEqual([expect.objectContaining({ event: 'password_check_failed', userId: 7, details: { action: 'account_delete' } })]);
  });

  it('salasanan vaihto ja tilin poisto kirjataan', async () => {
    const token = tokenFor(7, 'Ville');
    expect((await api('/api/profile/password', { method: 'POST', token, json: { currentPassword: PASSWORD, password: 'Uusi-Pitkä-Lause-42' } })).status).toBe(200);
    expect((await api('/api/profile/me', { method: 'DELETE', token: tokenFor(7, 'Ville', 1), json: { currentPassword: PASSWORD } })).status).toBe(200);
    await new Promise(r => setTimeout(r, 20));
    expect(storedEvents().map(e => e.event)).toEqual(['password_changed', 'account_deleted']);
  });

  it('new accounts are counted without a name or id', async () => {
    const headers = { 'X-Forwarded-For': '203.0.113.60' };
    expect((await api('/api/auth/guest', { method: 'POST', headers, json: { username: 'Laskettava' } })).status).toBe(201);
    expect((await api('/api/auth/register', { method: 'POST', headers, json: { username: 'Laskettava2', password: PASSWORD } })).status).toBe(201);
    expect(countedUsage()).toEqual(['account_guest', 'account_registered']);
  });

  it('vanhat tapahtumat poistetaan 90 päivän jälkeen', async () => {
    const { purgeOldSecurityEvents } = await import('../../src/security/events');
    await purgeOldSecurityEvents();
    const call = poolMock.query.mock.calls.find(([sql]) => /DELETE FROM security_events/i.test(sql as string));
    expect(call?.[1]).toEqual([90]);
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
    // Rajan ylitys näkyy tietoturvalokissa
    expect(storedEvents().some(e => e.event === 'rate_limited' && e.userId === 17 && e.details?.limit === 'sensitive')).toBe(true);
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
