import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { startServer, tokenFor } from './helpers';
import { countedUsage, defaultQuery, poolMock, sessions, tokenVersions } from './mocks';
import { clearTokenCache } from '../../src/auth/tokens';
import { clearMailLimits } from '../../src/auth/mailLimit';

// Security tests: authentication, permissions, limits on input, and attack scenarios. The database is a
// stand-in (mocks.ts); each test says what is in "the database".

const FRONTEND = 'https://bowl.example';
process.env.FRONTEND_URL = FRONTEND;

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));
const mailer = vi.hoisted(() => ({
  sendMail: vi.fn(async (_to: string, _subject: string, _text: string) => {}), mailAvailable: vi.fn(() => true), checkMail: vi.fn(async () => {}),
}));
vi.mock('../../src/utils/mailer', () => mailer);

const PASSWORD = 'oikea-salasana';
const HASH = bcrypt.hashSync(PASSWORD, 4);

// User 7 in "the database": a registered account with an e-mail address
const user7 = () => ({
  id: 7, username: 'Ville', password_hash: HASH, token_version: tokenVersions.get(7) ?? 0, email: 'ville@example.com',
  avatar_emoji: null, avatar_color: null, avatar_image: null, puppet: null, friend_code: 'ABC234', bio: null, banner_image: null, created_at: new Date(),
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
  sessions.clear();
  clearTokenCache();
  mailer.sendMail.mockClear();
  clearMailLimits();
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

describe('login tokens (JWT)', () => {
  it('a valid token is accepted', async () => {
    expect((await api('/api/profile/me', { token: tokenFor(7, 'Ville') })).status).toBe(200);
  });

  it('a token signed with the wrong key is rejected', async () => {
    const forged = jwt.sign({ userId: 7, username: 'Ville', tv: 0 }, 'arvattu-avain');
    expect((await api('/api/profile/me', { token: forged })).status).toBe(401);
  });

  it('an unsigned token (alg: none) is rejected', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ userId: 7, username: 'Ville', tv: 0 })).toString('base64url');
    expect((await api('/api/profile/me', { token: `${header}.${payload}.` })).status).toBe(401);
  });

  it('an expired token is rejected', async () => {
    const expired = jwt.sign({ userId: 7, username: 'Ville', tv: 0, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET!);
    expect((await api('/api/profile/me', { token: expired })).status).toBe(401);
  });

  it('changing the password revokes old tokens and gives a new one', async () => {
    const old = tokenFor(7, 'Ville');
    const res = await api('/api/profile/password', { method: 'POST', token: old, json: { password: 'uusi-salasana', currentPassword: PASSWORD } });
    expect(res.status).toBe(200);
    const { token } = await res.json() as { token: string };
    expect((await api('/api/profile/me', { token: old })).status).toBe(401);
    expect((await api('/api/profile/me', { token })).status).toBe(200);
  });

  it('a token is valid for 7 days, and one from the time before the logins were stored becomes a login', async () => {
    const res = await api('/api/auth/refresh', { method: 'POST', token: tokenFor(7, 'Ville') });
    expect(res.status).toBe(200);
    const { token, username } = await res.json() as { token: string; username: string };
    // The name may have been changed on another device
    expect(username).toBe('Ville');
    const claims = jwt.decode(token) as { iat: number; exp: number; userId: number; sid: number };
    expect(sessions.get(claims.sid)?.userId).toBe(7);
    expect(claims.userId).toBe(7);
    expect(claims.exp - claims.iat).toBe(7 * 24 * 60 * 60);
    expect((await api('/api/profile/me', { token })).status).toBe(200);
  });

  it('an expired or revoked token cannot be renewed', async () => {
    const expired = jwt.sign({ userId: 7, username: 'Ville', tv: 0, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET!);
    expect((await api('/api/auth/refresh', { method: 'POST', token: expired })).status).toBe(401);
    tokenVersions.set(7, 1); // the password was changed on another device
    expect((await api('/api/auth/refresh', { method: 'POST', token: tokenFor(7, 'Ville') })).status).toBe(401);
  });

  // The claims of a token, and a real login with a password
  const claimsOf = (token: string) => jwt.decode(token) as { iat: number; exp: number; sid: number };
  async function logIn() {
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      !/SELECT token_version FROM users/i.test(sql) && /FROM users WHERE (id = \$1|LOWER\(username\) = LOWER\(\$1\))/i.test(sql) && [7, 'Ville'].includes(params[0] as number | string)
        ? { rows: [user7()], rowCount: 1 }
        : defaultQuery(sql, params));
    const res = await api('/api/auth/login', { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.70' }, json: { username: 'Ville', password: PASSWORD } });
    expect(res.status).toBe(200);
    return (await res.json() as { token: string }).token;
  }
  const renew = (token: string) => api('/api/auth/refresh', { method: 'POST', token });
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  it('logging out ends the login on the server, and only on that device', async () => {
    const [phone, computer] = [await logIn(), await logIn()];
    const open = (token: string) => connect(`${url}/presence`, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
    const [phoneSocket, computerSocket] = [open(phone), open(computer)];
    await Promise.all([phoneSocket, computerSocket].map(s => new Promise<void>(resolve => s.once('connect', () => resolve()))));
    const closed = new Promise<string>(resolve => phoneSocket.once('disconnect', resolve));

    expect((await api('/api/auth/logout', { method: 'POST', token: phone })).status).toBe(200);
    expect(await closed).toBe('io server disconnect');
    expect((await api('/api/profile/me', { token: phone })).status).toBe(401);
    // A copy of the token cannot be renewed either
    expect((await renew(phone)).status).toBe(401);

    expect((await api('/api/profile/me', { token: computer })).status).toBe(200);
    expect(computerSocket.connected).toBe(true);
    computerSocket.disconnect();
  });

  it('a login with a password can be renewed for 30 days at most', async () => {
    const token = await logIn();
    const { sid } = claimsOf(token);
    sessions.get(sid)!.startedAt = daysAgo(28);
    const late = await (await renew(token)).json() as { token: string };
    // Only the two days that are left, not a new week
    expect(claimsOf(late.token).sid).toBe(sid);
    expect((claimsOf(late.token).exp - Date.now() / 1000) / (24 * 60 * 60)).toBeCloseTo(2, 2);
    sessions.get(sid)!.startedAt = daysAgo(30);
    expect((await renew(late.token)).status).toBe(401);
  });

  it('a guest stays logged in for 90 days after the last use, however old the login is', async () => {
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      !/SELECT token_version FROM users/i.test(sql) && /FROM users WHERE id = \$1/i.test(sql)
        ? { rows: [{ ...user7(), password_hash: 'guest' }], rowCount: 1 }
        : defaultQuery(sql, params));
    const res = await api('/api/auth/guest', { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.71' }, json: { username: 'Vieras' } });
    const { token } = await res.json() as { token: string };
    expect(claimsOf(token).exp - claimsOf(token).iat).toBe(90 * 24 * 60 * 60);

    sessions.set(9001, { userId: 7, startedAt: daysAgo(400) });
    const old = jwt.sign({ userId: 7, username: 'Vieras', tv: 0, sid: 9001 }, process.env.JWT_SECRET!, { expiresIn: '1h' });
    const next = claimsOf((await (await renew(old)).json() as { token: string }).token);
    expect(next.exp - next.iat).toBe(90 * 24 * 60 * 60);
  });

  it('a token with the login number of someone else is not valid', async () => {
    sessions.set(9000, { userId: 8, startedAt: new Date() });
    const mixed = jwt.sign({ userId: 7, username: 'Ville', tv: 0, sid: 9000 }, process.env.JWT_SECRET!, { expiresIn: '1h' });
    expect((await api('/api/profile/me', { token: mixed })).status).toBe(401);
  });

  it('the token of a deleted user is not valid', async () => {
    tokenVersions.set(7, null);
    expect((await api('/api/profile/me', { token: tokenFor(7, 'Ville') })).status).toBe(401);
  });

  it('a revoked token does not give a real-time connection', async () => {
    tokenVersions.set(7, 3);
    const socket = connect(`${url}/presence`, { auth: { token: tokenFor(7, 'Ville', 2) }, transports: ['websocket'], forceNew: true, reconnection: false });
    const error = await new Promise<Error>(resolve => socket.once('connect_error', resolve));
    socket.disconnect();
    expect(error.message).toBe('Invalid token');
  });

  it('revoking closes a connection that is already open', async () => {
    const socket = connect(`${url}/presence`, { auth: { token: tokenFor(7, 'Ville') }, transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise<void>(resolve => socket.once('connect', () => resolve()));
    const disconnected = new Promise<string>(resolve => socket.once('disconnect', resolve));
    await api('/api/profile/password', { method: 'POST', token: tokenFor(7, 'Ville'), json: { password: 'uusi-salasana', currentPassword: PASSWORD } });
    expect(await disconnected).toBe('io server disconnect');
  });
});

describe('against account takeover', () => {
  it('the e-mail address cannot be changed without the current password', async () => {
    const res = await api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email: 'hyokkaaja@example.com' } });
    expect(res.status).toBe(403);
    expect(poolMock.query.mock.calls.some(([sql]) => /UPDATE users SET .*email/i.test(sql as string))).toBe(false);
  });

  it('a wrong password is rejected and the right one accepted', async () => {
    const change = (currentPassword: string) => api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email: 'uusi@example.com', currentPassword } });
    expect((await change('arvaus')).status).toBe(403);
    expect((await change(PASSWORD)).status).toBe(200);
  });

  it('other profile changes do not need the password', async () => {
    const res = await api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email: 'ville@example.com', bio: 'moi' } });
    expect(res.status).toBe(200);
  });

  it('the account cannot be deleted without the password', async () => {
    const res = await api('/api/profile/me', { method: 'DELETE', token: tokenFor(7, 'Ville'), json: {} });
    expect(res.status).toBe(403);
    expect(poolMock.query.mock.calls.some(([sql]) => /DELETE FROM users/i.test(sql as string))).toBe(false);
  });

  it('the reset link always points to our own site, whatever the request claims', async () => {
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE email IS NOT NULL/i.test(sql) ? { rows: [user7()], rowCount: 1 } : defaultQuery(sql, params));
    const res = await api('/api/auth/forgot', {
      method: 'POST', json: { identifier: 'Ville' },
      headers: { Origin: 'https://evil.example', 'X-Forwarded-Host': 'evil.example' },
    });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(mailer.sendMail).toHaveBeenCalled());
    const text = mailer.sendMail.mock.calls[0]![2];
    expect(text).toContain(`${FRONTEND}/reset-password?token=`);
    expect(text).not.toContain('evil.example');
  });

  it('the answer to a reset request is the same whether or not the account exists', async () => {
    const unknown = await (await api('/api/auth/forgot', { method: 'POST', json: { identifier: 'eiole' } })).json();
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE email IS NOT NULL/i.test(sql) ? { rows: [user7()], rowCount: 1 } : defaultQuery(sql, params));
    const known = await (await api('/api/auth/forgot', { method: 'POST', json: { identifier: 'Ville' } })).json();
    expect(known).toEqual(unknown);
  });

  it('a name with a character that the database does not accept is not a fault of the server', async () => {
    const [login, forgot] = await Promise.all([
      api('/api/auth/login', { method: 'POST', json: { username: 'Vil\0le', password: PASSWORD } }),
      api('/api/auth/forgot', { method: 'POST', json: { identifier: 'Vil\0le' } }),
    ]);
    expect([login.status, forgot.status]).toEqual([400, 400]);
    expect(poolMock.query.mock.calls.filter(([, params]) => JSON.stringify(params ?? []).includes('\\u0000'))).toEqual([]);
  });

  it('says so when the server cannot send e-mail, in the same way for every name', async () => {
    mailer.mailAvailable.mockReturnValue(false);
    try {
      const answers = await Promise.all(['eiole', 'Ville'].map(identifier => api('/api/auth/forgot', { method: 'POST', json: { identifier } })));
      expect(answers.map(r => r.status)).toEqual([503, 503]);
      expect(await answers[0]!.text()).toBe(await answers[1]!.text());
      const signUp = await api('/api/auth/register', { method: 'POST', json: { username: 'Uusi', password: 'pitka-ja-outo-8', email: 'uusi@example.com' } });
      expect(signUp.status).toBe(503);
      expect(mailer.sendMail).not.toHaveBeenCalled();
    } finally {
      mailer.mailAvailable.mockReturnValue(true);
    }
  });

  it('the new password may not be the username, and the link is not used up by trying', async () => {
    const used = vi.fn();
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (/^\s*SELECT u.username FROM password_resets/i.test(sql)) return { rows: [{ username: 'VillePelaaja' }], rowCount: 1 };
      if (/UPDATE password_resets/i.test(sql)) used();
      return defaultQuery(sql, params);
    });
    const res = await api('/api/auth/reset', { method: 'POST', json: { token: 'a'.repeat(64), password: 'villepelaaja1' } });
    expect(res.status).toBe(400);
    expect(used).not.toHaveBeenCalled();
  });

  it('a reset link works only once and logs out all devices', async () => {
    let used = false;
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (/^\s*SELECT u.username FROM password_resets/i.test(sql)) return { rows: [{ username: 'Ville' }], rowCount: 1 };
      // The token is marked as used in the same query that checks it (no race condition)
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

describe('e-mail verification', () => {
  // A "database" where the address taken@example.com already belongs to another account
  const withTakenAddress = () => poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (/FROM users WHERE LOWER\(email\) = \$1/i.test(sql)) {
      return params[0] === 'taken@example.com' ? { rows: [{ id: 99 }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (!/SELECT token_version FROM users/i.test(sql) && /FROM users WHERE id = \$1/i.test(sql) && [7, 8].includes(params[0] as number)) return { rows: [{ ...user7(), id: params[0] }], rowCount: 1 };
    return defaultQuery(sql, params);
  });
  const register = (email: string, username: string) =>
    api('/api/auth/register', { method: 'POST', json: { username, password: 'pitka-salasana', email } });
  const mailTo = (address: string) => mailer.sendMail.mock.calls.filter(([to]) => to === address);

  it('signing up does not reveal whether an e-mail address is already in use', async () => {
    withTakenAddress();
    const free = await register('vapaa@example.com', 'Uusi1');
    const taken = await register('taken@example.com', 'Uusi2');
    expect(free.status).toBe(201);
    expect(taken.status).toBe(201);
    const pending = async (res: Response) => ((await res.json()) as { emailPending: boolean }).emailPending;
    expect(await pending(taken)).toBe(true);
    expect(await pending(free)).toBe(true);
    // The address is not stored on the account before it is verified
    expect(poolMock.query.mock.calls.some(([sql]) => /INSERT INTO users \([^)]*email/i.test(sql as string))).toBe(false);
  });

  it('a free address gets a verification link, a taken one only a notice without a link', async () => {
    withTakenAddress();
    await register('vapaa@example.com', 'Uusi1');
    clearMailLimits(); // the stand-in gives both the same user id
    await register('taken@example.com', 'Uusi2');
    await vi.waitFor(() => expect(mailer.sendMail).toHaveBeenCalledTimes(2));
    expect(mailTo('vapaa@example.com')[0]![2]).toContain(`${FRONTEND}/verify-email?token=`);
    expect(mailTo('taken@example.com')[0]![2]).not.toContain('token=');
  });

  it('a new address in the profile waits for verification, and the answer is the same whether or not it is taken', async () => {
    withTakenAddress();
    const change = (email: string) => api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { email, currentPassword: PASSWORD } });
    const free = await change('vapaa@example.com');
    clearMailLimits();
    const taken = await change('taken@example.com');
    expect(free.status).toBe(200);
    expect(taken.status).toBe(200);
    expect(poolMock.query.mock.calls.some(([sql]) => /UPDATE users SET .*email/i.test(sql as string))).toBe(false);
    const inserts = poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO email_verifications/i.test(sql as string));
    expect(inserts.map(([, params]) => (params as unknown[])[1])).toEqual(['vapaa@example.com', 'taken@example.com']);
  });

  it('the message has the present name of the player, also when the name and the address are changed together', async () => {
    withTakenAddress();
    // The login token still has the name from before
    await api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Before'), json: { username: 'Ville', email: 'vapaa@example.com', currentPassword: PASSWORD } });
    await vi.waitFor(() => expect(mailTo('vapaa@example.com')).toHaveLength(1));
    expect(mailTo('vapaa@example.com')[0]![2]).toContain('Hi Ville!');
  });

  it('a verification link works only once and takes the address into use', async () => {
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

  it('the same address gets only one message a minute (against filling an inbox), and the player is told', async () => {
    withTakenAddress();
    const change = (email: string, username = 'Ville') => api('/api/profile/me', { method: 'PATCH', token: tokenFor(8, 'Ville'), json: { email, username, currentPassword: PASSWORD } });
    expect((await change('a@example.com')).status).toBe(200);
    const again = await change('a@example.com', 'Toinen');
    expect(again.status).toBe(429);
    expect(((await again.json()) as { error: string }).error).toContain('Wait a minute');
    // Nothing else in the form is saved either
    expect(poolMock.query.mock.calls.filter(([sql, params]) => /UPDATE users SET/i.test(sql as string) && (params as unknown[]).includes('Toinen'))).toEqual([]);
    await vi.waitFor(() => expect(mailTo('a@example.com')).toHaveLength(1));
  });

  it('a mistyped address can be corrected at once, and the link to the wrong one stops working', async () => {
    withTakenAddress();
    const change = (email: string) => api('/api/profile/me', { method: 'PATCH', token: tokenFor(8, 'Ville'), json: { email, currentPassword: PASSWORD } });
    expect((await change('ville@uusi.con')).status).toBe(200);
    expect((await change('ville@uusi.com')).status).toBe(200);
    await vi.waitFor(() => expect(mailTo('ville@uusi.com')).toHaveLength(1));
    expect(mailTo('ville@uusi.com')[0]![2]).toContain('/verify-email?token=');
    const deleted = poolMock.query.mock.calls.filter(([sql]) => /DELETE FROM email_verifications WHERE user_id = \$1 AND email <> \$2/i.test(sql as string));
    expect(deleted[deleted.length - 1]![1]).toEqual([8, 'ville@uusi.com']);
  });

  it('the link can be sent again without the password, but only to the address that is waiting', async () => {
    let waiting: string | null = null;
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /AS pending_email/i.test(sql) ? { rows: [{ ...user7(), id: 8, pending_email: waiting }], rowCount: 1 } : defaultQuery(sql, params));
    const again = () => api('/api/profile/email/resend', { method: 'POST', token: tokenFor(8, 'Ville'), json: { email: 'other@example.com' } });
    expect((await again()).status).toBe(409);
    waiting = 'ville@example.com';
    expect((await again()).status).toBe(200);
    expect((await again()).status).toBe(429);
    await vi.waitFor(() => expect(mailer.sendMail.mock.calls.map(([to]) => to)).toEqual(['ville@example.com']));
  });

  it('nobody can sign up with an address that has already had its messages, but the account can be made without it', async () => {
    withTakenAddress();
    const register = (username: string, email?: string) => api('/api/auth/register', { method: 'POST', json: { username, password: 'pitka-salasana', email } });
    expect((await register('Uusi1', 'sama@example.com')).status).toBe(201);
    const second = await register('Uusi2', 'sama@example.com');
    expect(second.status).toBe(429);
    expect(((await second.json()) as { error: string }).error).toContain('Leave the email empty');
    expect((await register('Uusi2')).status).toBe(201);
    await vi.waitFor(() => expect(mailTo('sama@example.com')).toHaveLength(1));
  });

  it('an invalid verification link is rejected without a database query', async () => {
    const res = await api('/api/auth/verify-email', { method: 'POST', json: { token: "x' OR 1=1 --" } });
    expect(res.status).toBe(400);
    expect(poolMock.query.mock.calls.some(([sql]) => /email_verifications/i.test(sql as string))).toBe(false);
  });
});

describe('guessing passwords', () => {
  it('an account is locked for a while after too many wrong passwords', async () => {
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE LOWER\(username\) = LOWER\(\$1\)/i.test(sql) ? { rows: [{ ...user7(), username: 'Arvattava' }], rowCount: 1 } : defaultQuery(sql, params));
    const headers = { 'X-Forwarded-For': '203.0.113.72' };
    const login = (password: string, username = 'Arvattava') => api('/api/auth/login', { method: 'POST', headers, json: { username, password } });
    // Typing the name in another way does not give more guesses. The database gives the same account for all of these.
    const ways = ['Arvattava', 'arvattava', 'ARVATTAVA', 'ArVaTtAvA'];
    for (let i = 0; i < 10; i++) expect((await login(`arvaus-${i}`, ways[i % 4])).status).toBe(401);
    // Locked even with the right password: someone guessing must not learn that they got it right
    for (const way of [...ways, 'an unusual way that only the database understands']) expect((await login(PASSWORD, way)).status).toBe(429);
  });

  it('a password reset opens a locked account', async () => {
    const user = { ...user7(), username: 'Unohtaja' };
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (/FROM users WHERE LOWER\(username\) = LOWER\(\$1\)/i.test(sql)) return { rows: [user], rowCount: 1 };
      if (/^\s*SELECT u.username FROM password_resets/i.test(sql)) return { rows: [{ username: user.username }], rowCount: 1 };
      if (/UPDATE password_resets SET used_at = now\(\)\s+WHERE token_hash/i.test(sql)) {
        user.password_hash = params[1] as string;
        return { rows: [{ user_id: 7 }], rowCount: 1 };
      }
      return defaultQuery(sql, params);
    });
    const headers = { 'X-Forwarded-For': '203.0.113.73' };
    const login = async (password: string) => (await api('/api/auth/login', { method: 'POST', headers, json: { username: 'Unohtaja', password } })).status;
    for (let i = 0; i < 10; i++) expect(await login(`arvaus-${i}`)).toBe(401);
    expect(await login(PASSWORD)).toBe(429);

    const reset = await api('/api/auth/reset', { method: 'POST', headers, json: { token: 'b'.repeat(64), password: 'uusi-salasana' } });
    expect(reset.status).toBe(200);
    expect(await login('uusi-salasana')).toBe(200);
  });
});

// The stored security events (INSERT INTO security_events) from the calls to the query stand-in
type StoredEvent = { event: string; userId: number | null; username: string | null; ipHash: string | null; details: Record<string, unknown> | null };
function storedEvents(): StoredEvent[] {
  return poolMock.query.mock.calls
    .filter(([sql]) => /INSERT INTO security_events/i.test(sql as string))
    .map(([, params]) => {
      const [event, userId, username, ipHash, details] = params as [string, number | null, string | null, string | null, string | null];
      return { event, userId, username, ipHash, details: details ? JSON.parse(details) : null };
    });
}

describe('security event log', () => {
  beforeEach(() => { poolMock.query.mockClear(); });

  it('a wrong password and a lockout are logged; the IP only as a hash, the password never', async () => {
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE LOWER\(username\) = LOWER\(\$1\)/i.test(sql) ? { rows: [{ ...user7(), id: 27, username: 'Lokitettava' }], rowCount: 1 } : defaultQuery(sql, params));
    // An own test address (reserved for documentation), so the limit per IP address does not share its quota
    // with other tests
    const headers = { 'X-Forwarded-For': '203.0.113.7' };
    const login = (password: string) => api('/api/auth/login', { method: 'POST', headers, json: { username: 'Lokitettava', password } });
    for (let i = 0; i < 10; i++) await login(`salainen-arvaus-${i}`);
    await new Promise(r => setTimeout(r, 20));

    const events = storedEvents();
    const failed = events.filter(e => e.event === 'login_failed');
    expect(failed).toHaveLength(10);
    expect(failed[0]).toMatchObject({ userId: 27, username: 'Lokitettava', details: { reason: 'wrong_password' } });
    expect(events.filter(e => e.event === 'login_locked')).toHaveLength(1);
    // IP hash: 64 hex characters, the same every time, not the address itself
    expect(failed[0]!.ipHash).toMatch(/^[a-f0-9]{64}$/);
    expect(new Set(failed.map(e => e.ipHash)).size).toBe(1);
    const allParams = JSON.stringify(poolMock.query.mock.calls.filter(([sql]) => /security_events/i.test(sql as string)));
    expect(allParams).not.toContain('salainen-arvaus');
    expect(allParams).not.toContain('203.0.113.7');
  });

  it('an unknown account is logged without the typed name (it may be a password entered by accident)', async () => {
    await api('/api/auth/login', { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.8' }, json: { username: 'Password123byaccident', password: 'x' } });
    await new Promise(r => setTimeout(r, 20));
    const [event] = storedEvents();
    expect(event).toMatchObject({ event: 'login_failed', userId: null, username: null, details: { reason: 'unknown_user' } });
  });

  it('a wrong current password in a sensitive action is logged', async () => {
    const res = await api('/api/profile/me', { method: 'DELETE', token: tokenFor(7, 'Ville'), json: { currentPassword: 'wrong' } });
    expect(res.status).toBe(403);
    await new Promise(r => setTimeout(r, 20));
    expect(storedEvents()).toEqual([expect.objectContaining({ event: 'password_check_failed', userId: 7, details: { action: 'account_delete' } })]);
  });

  it('changing the password and deleting the account are logged', async () => {
    const token = tokenFor(7, 'Ville');
    expect((await api('/api/profile/password', { method: 'POST', token, json: { currentPassword: PASSWORD, password: 'A-New-Long-Phrase-42' } })).status).toBe(200);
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

  it('guest accounts are deleted after 90 days without use, accounts with a password never', async () => {
    const { purgeUnusedGuests } = await import('../../src/auth/guests');
    await purgeUnusedGuests();
    const call = poolMock.query.mock.calls.find(([sql]) => /DELETE FROM users/i.test(sql as string));
    expect(call?.[0]).toContain('password_hash = $1 AND last_active_at < now()');
    expect(call?.[1]).toEqual(['guest', 90, 500]);
  });

  it('old events are deleted after 90 days', async () => {
    const { purgeOldSecurityEvents } = await import('../../src/security/events');
    await purgeOldSecurityEvents();
    const call = poolMock.query.mock.calls.find(([sql]) => /DELETE FROM security_events/i.test(sql as string));
    expect(call?.[1]).toEqual([90]);
  });
});

describe('guessing the password with a stolen token', () => {
  it('attempts to confirm the password are limited per user', async () => {
    // An own user (17), so that attempts in other tests do not use up the same quota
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
    // Hitting the limit shows in the security log
    expect(storedEvents().some(e => e.event === 'rate_limited' && e.userId === 17 && e.details?.limit === 'sensitive')).toBe(true);
  });
});

describe('faults in browsers', () => {
  const fault = { kind: 'error', message: 'Bad value "Ville"', stack: 'at x (https://bowl.example/assets/a-1.js:1:2)', page: '/room/ABCD', version: 'abc1234' };
  const send = (json: unknown, ip: string) => api('/api/faults', { method: 'POST', headers: { 'X-Forwarded-For': ip }, json });

  it('are stored without a login and without anything about the player', async () => {
    poolMock.query.mockClear();
    expect((await send({ ...fault, username: 'Ville' }, '203.0.113.80')).status).toBe(204);
    const call = await vi.waitFor(() => {
      const found = poolMock.query.mock.calls.find(([sql]) => /INSERT INTO client_faults/i.test(sql as string));
      expect(found).toBeDefined();
      return found!;
    });
    expect((call[1] as unknown[]).slice(1, 7)).toEqual(['error', 'Bad value <value>', 'a-1.js:1:2', '/room/*', expect.any(String), 'abc1234']);
    expect(JSON.stringify(call[1])).not.toMatch(/Ville|ABCD|203\.0/);
  });

  it('are refused in the wrong form, and when one address sends too many', async () => {
    expect((await send({ kind: 'other' }, '203.0.113.81')).status).toBe(400);
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await send(fault, '203.0.113.82')).status);
    expect(statuses.slice(0, 20).every(s => s === 204)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});

describe('limits on input', () => {
  it('a push subscription accepts only the push services of browser vendors (against SSRF)', async () => {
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

  it('a username cannot mix writing systems (impersonation)', async () => {
    const res = await api('/api/auth/guest', { method: 'POST', json: { username: 'Vіlle' } }); // Cyrillic і
    expect(res.status).toBe(400);
  });

  it('a username cannot be invisible or use phonetic look-alike letters', async () => {
    const headers = { 'X-Forwarded-For': '203.0.113.61' };
    for (const username of ['\u3164\u3164\u3164', 'K\u0251lle']) {
      const res = await api('/api/auth/guest', { method: 'POST', headers, json: { username } });
      expect(res.status, JSON.stringify(username)).toBe(400);
    }
    expect(poolMock.query.mock.calls.some(([sql]) => /INSERT INTO users/i.test(sql as string))).toBe(false);
  });

  it('an account made before the username rules can still log in', async () => {
    const username = 'K\u0251lle';
    poolMock.query.mockImplementation(async (sql: string, params: unknown[] = []) =>
      /FROM users WHERE LOWER\(username\) = LOWER\(\$1\)/i.test(sql) && params[0] === username ? { rows: [{ ...user7(), username }], rowCount: 1 } : defaultQuery(sql, params));
    const headers = { 'X-Forwarded-For': '203.0.113.62' };
    const res = await api('/api/auth/login', { method: 'POST', headers, json: { username, password: PASSWORD } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { username } });
  });

  it('a bio with no visible character is saved as empty, and emoji are kept', async () => {
    const savedBio = async (bio: string) => {
      poolMock.query.mockClear();
      const res = await api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { bio } });
      expect(res.status).toBe(200);
      const update = poolMock.query.mock.calls.find(([sql]) => /UPDATE users SET bio = \$1/i.test(sql as string));
      return update?.[1]?.[0];
    };
    expect(await savedBio('\u3164\u3164')).toBeNull();
    expect(await savedBio('Moi \u2764\ufe0f')).toBe('Moi \u2764\ufe0f');
  });

  it('a request that is too large is rejected before it is handled', async () => {
    const res = await api('/api/feedback', { method: 'POST', token: tokenFor(7, 'Ville'), json: { category: 'bug', message: 'x'.repeat(20_000) } });
    expect(res.status).toBe(413);
  });

  it('a request without a body gets an answer that explains it', async () => {
    const res = await api('/api/games', { method: 'POST', token: tokenFor(7, 'Ville') });
    expect([res.status, await res.json()]).toEqual([400, { error: 'The mode is required (classic or extended)' }]);
  });

  it('a colour that is not text is not saved', async () => {
    for (const avatarColor of [['#aaaaaa'], 'red']) {
      const res = await api('/api/profile/me', { method: 'PATCH', token: tokenFor(7, 'Ville'), json: { avatarColor } });
      expect([res.status, await res.json()], JSON.stringify(avatarColor)).toEqual([400, { error: 'Invalid colour' }]);
    }
  });

  it('only a puppet that the editor can make is saved', async () => {
    for (const puppet of ['<script>', 7, ['5'], 'z'.repeat(25), '5'.repeat(5_000)]) {
      const res = await api('/api/profile/me', { method: 'PATCH', token: tokenFor(9, 'Aino'), json: { puppet } });
      expect([res.status, await res.json()], JSON.stringify(puppet)).toEqual([400, { error: 'Invalid puppet' }]);
    }
  });

  it('a profile picture made of text is not saved as an emoji', async () => {
    const res = await api('/api/profile/me', { method: 'PATCH', token: tokenFor(8, 'Kalle'), json: { avatarEmoji: 'ADMIN' } });
    expect([res.status, await res.json()]).toEqual([400, { error: 'Invalid emoji' }]);
  });

  it('an address that cannot be read is answered as JSON', async () => {
    const res = await api('/api/friends/%E0%A4%A/profile', { token: tokenFor(7, 'Ville') });
    expect([res.status, await res.json()]).toEqual([400, { error: 'Invalid request' }]);
  });

  it('a NUL character, which the database would refuse, is answered as a mistake of the sender', async () => {
    const query = poolMock.query.mock.calls.length;
    for (const [path, body] of [['/api/feedback', { category: 'idea', message: 'a\0b' }], ['/api/push/subscribe', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/a\0b', keys: { p256dh: 'a', auth: 'b' } } }]] as const) {
      const res = await api(path, { method: 'POST', token: tokenFor(7, 'Ville'), json: body });
      expect([res.status, await res.json()], path).toEqual([400, { error: 'Invalid request' }]);
    }
    expect(poolMock.query.mock.calls.slice(query).filter(([sql]) => /INSERT/.test(sql))).toEqual([]);
  });

  it('a user id that is too large does not break the query', async () => {
    const res = await api('/api/friends/99999999999/profile', { token: tokenFor(7, 'Ville') });
    expect(res.status).toBe(400);
  });
});

describe('permissions', () => {
  it('the profile of a player who is not a friend is not visible', async () => {
    const res = await api('/api/friends/8/profile', { token: tokenFor(7, 'Ville') });
    expect(res.status).toBe(403);
  });

  it('the API does not answer without a login', async () => {
    for (const path of ['/api/profile/me', '/api/friends', '/api/flags/records?level=easy&count=10']) {
      expect((await api(path)).status, path).toBe(401);
    }
  });
});

describe('security headers', () => {
  it('API responses cannot be embedded and cannot run scripts', async () => {
    const res = await api('/api/health');
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-powered-by')).toBeNull();
  });

  it('only the pictures of flags may have a style of their own', async () => {
    expect((await api('/api/flags/img/abcdef')).headers.get('content-security-policy')).toContain("style-src 'unsafe-inline'");
  });

  it('an address that does not exist is answered as JSON, with the same headers', async () => {
    for (const [path, method] of [['/api/nothing-here', 'GET'], ['/api/health', 'DELETE'], ['/games', 'POST']] as const) {
      const res = await api(path, { method });
      expect([res.status, await res.json()], path).toEqual([404, { error: 'Not found' }]);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      if (path.startsWith('/api')) expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    }
  });

  it('the handoff page at the old address allows only its own script', async () => {
    const csp = (await api('/games')).headers.get('content-security-policy') ?? '';
    expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).not.toContain('unsafe-inline');
  });
});
