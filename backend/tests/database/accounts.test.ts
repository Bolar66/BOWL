import { randomBytes } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { hashToken, purgeExpiredVerifications } from '../../src/auth/emailVerification';
import { purgeGamesWithoutPlayers, purgeUnusedGuests } from '../../src/auth/guests';
import { purgeExpiredResets } from '../../src/auth/passwordReset';
import { purgeExpiredSessions } from '../../src/auth/tokens';
import { purgeOldRequests } from '../../src/db/friendRequests';
import { pool } from '../../src/db/pool';
import { clearTrouble, countTrouble } from '../../src/monitoring/alerts';
import { cleanFault, purgeOldFaults, saveFault } from '../../src/monitoring/clientFaults';
import { purgeOldSecurityEvents } from '../../src/security/events';
import { api, enter, guest, member, newName, ok, open, useRealServer } from './helpers';
import { DEFAULT_LOOK, writeLook } from '../../../shared/puppet';

const mailer = vi.hoisted(() => ({
  sendMail: vi.fn(async (_to: string, _subject: string, _text: string) => {}), mailAvailable: () => true, checkMail: async () => {},
}));
vi.mock('../../src/utils/mailer', () => mailer);
useRealServer();

describe('accounts in a real database', () => {
  it('friends see each other’s statistics, and can stop being friends', async () => {
    const [me, friend] = [await member(), await member()];
    const { profile } = await ok('/profile/me', { token: friend.token });
    expect((await ok(`/friends/lookup/${profile.friendCode}`, { token: me.token })).relation).toBe('none');
    expect((await ok('/friends/requests', { method: 'POST', token: me.token, body: { code: profile.friendCode } })).relation).toBe('outgoing');
    expect((await ok('/friends', { token: friend.token })).incoming).toHaveLength(1);
    await ok(`/friends/requests/${me.id}/accept`, { method: 'POST', token: friend.token });
    expect((await ok('/friends', { token: me.token })).friends).toEqual([expect.objectContaining({ username: friend.name })]);
    const seen = await ok(`/friends/${friend.id}/profile?range=30d`, { token: me.token });
    expect(seen).toMatchObject({ headToHead: { games: 0, myWins: 0, theirWins: 0 }, flagHeadToHead: { games: 0 }, triviaHeadToHead: { games: 0 }, triviaStats: [], stats: { games: [] } });
    await ok(`/friends/${friend.id}`, { method: 'DELETE', token: me.token });
    expect((await ok('/friends', { token: me.token })).friends).toEqual([]);
  });

  it('a friend is invited to any game, and changing the game sends a new invite', async () => {
    const [me, friend] = [await member(), await member()];
    const { profile } = await ok('/profile/me', { token: friend.token });
    await ok('/friends/requests', { method: 'POST', token: me.token, body: { code: profile.friendCode } });
    await ok(`/friends/requests/${me.id}/accept`, { method: 'POST', token: friend.token });
    const invites: { game: string; path: string }[] = [];
    (await open(friend, '/presence')).on('invite', ({ game, path }: { game: string; path: string }) => invites.push({ game, path }));
    const invite = (roomCode: string) => api(`/friends/${friend.id}/invite`, { method: 'POST', token: me.token, body: { roomCode } });

    const [flags, trivia] = [await open(me, '/flags'), await open(me, '/trivia')];
    const flagRoom: string = (await flags.emitWithAck('fq:create', { solo: false, level: 'tourist' })).roomCode;
    const triviaRoom: string = (await trivia.emitWithAck('tv:create', { solo: false })).roomCode;
    // Only a player who is in the room can invite there
    expect((await invite(flagRoom)).status).toBe(400);
    await enter(flags, 'fq', flagRoom);
    await enter(trivia, 'tv', triviaRoom);

    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
      expect((await invite(flagRoom)).data).toEqual({ ok: true, reached: 'app' });
      later(4_000);
      expect((await invite(flagRoom)).data).toEqual({ ok: true, throttled: true });
      expect((await invite(triviaRoom)).data).toEqual({ ok: true, reached: 'app' });
      // Going back and forth between two rooms does not get past the pause
      expect((await invite(flagRoom)).data).toEqual({ ok: true, throttled: true });
      later(16_000);
      expect((await invite(triviaRoom)).data).toEqual({ ok: true, reached: 'app' });
    } finally {
      vi.useRealTimers();
    }
    const [flagInvite, triviaInvite] = [{ game: 'Flag Quiz', path: `/flag-quiz/${flagRoom}` }, { game: 'Brain Bowl', path: `/trivia/${triviaRoom}` }];
    await vi.waitFor(() => expect(invites).toEqual([flagInvite, triviaInvite, triviaInvite]));
  });

  it('the other player is told about a removed friend, but a stranger is not disturbed', async () => {
    const [me, other] = [await member(), await member()];
    const phone = await open(other, '/presence');
    const changed = vi.fn();
    phone.on('friends:changed', changed);
    const remove = () => ok(`/friends/${other.id}`, { method: 'DELETE', token: me.token });

    await remove();
    const { friendCode } = (await ok('/profile/me', { token: other.token })).profile;
    await ok('/friends/requests', { method: 'POST', token: me.token, body: { code: friendCode } });
    expect(changed).not.toHaveBeenCalled();
    await remove();
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect((await ok('/friends', { token: other.token })).incoming).toEqual([]);
  });

  it('a declined friend request cannot be sent again at once, and cancelling one does not send new notifications', async () => {
    const [me, other] = [await member(), await member()];
    const codeOf = async (account: typeof me) => (await ok('/profile/me', { token: account.token })).profile.friendCode as string;
    const [myCode, otherCode] = [await codeOf(me), await codeOf(other)];
    const ask = (from: typeof me, code: string) => api('/friends/requests', { method: 'POST', token: from.token, body: { code } });
    const phone = await open(other, '/presence');
    const told = vi.fn();
    phone.on('friends:request', told);

    // Asking and cancelling again and again: the other player is told once
    for (let i = 0; i < 3; i++) {
      expect((await ask(me, otherCode)).data.relation).toBe('outgoing');
      expect((await ok('/friends', { token: other.token })).incoming).toHaveLength(1);
      await ok(`/friends/${other.id}`, { method: 'DELETE', token: me.token });
    }
    expect((await ask(me, otherCode)).status).toBe(200);
    await ok(`/friends/${me.id}`, { method: 'DELETE', token: other.token });

    const again = await ask(me, otherCode);
    expect([again.status, again.data.error]).toEqual([409, expect.stringMatching(/^You asked this player not long ago\. You can ask again on \d+ [A-Z][a-z]+\.$/)]);
    expect(told).toHaveBeenCalledTimes(1);

    // The one who declined may change their mind
    expect((await ask(other, myCode)).data.relation).toBe('outgoing');
    expect((await ask(me, otherCode)).data.relation).toBe('friends');
    await ok(`/friends/${other.id}`, { method: 'DELETE', token: me.token });

    // After 30 days asking is possible again, and the row is not kept
    await pool.query("UPDATE friend_requests SET told_at = now() - interval '31 days', declined_at = now() - interval '31 days' WHERE requester_id = $1", [me.id]);
    expect((await ask(me, otherCode)).data.relation).toBe('outgoing');
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(2));
    await pool.query("UPDATE friend_requests SET told_at = now() - interval '31 days' WHERE requester_id = $1", [me.id]);
    await purgeOldRequests();
    expect((await pool.query('SELECT 1 FROM friend_requests WHERE requester_id = $1', [me.id])).rowCount).toBe(0);
  });

  it('an address is confirmed, and the password is reset with it', async () => {
    const email = `${newName().toLowerCase()}@example.com`;
    const account = await member(email);
    const linkIn = async (path: string) => {
      const text = await vi.waitFor(() => {
        const sent = mailer.sendMail.mock.calls.find(([to, , body]) => to === email && body.includes(path));
        expect(sent).toBeDefined();
        return sent![2];
      }, { timeout: 5_000 });
      return /token=([a-f0-9]{64})/.exec(text)![1];
    };
    await ok('/auth/verify-email', { method: 'POST', body: { token: await linkIn('/verify-email') } });
    expect((await ok('/profile/me', { token: account.token })).profile.email).toBe(email);

    // Many requests at the same time send one message
    await Promise.all(Array.from({ length: 5 }, () => ok('/auth/forgot', { method: 'POST', body: { identifier: account.name } })));
    const password = randomBytes(12).toString('hex');
    const token = await linkIn('/reset-password');
    // The own username is refused, and the link still works after that
    expect((await api('/auth/reset', { method: 'POST', body: { token, password: account.name } })).status).toBe(400);
    const reset = { method: 'POST', body: { token, password } };
    await ok('/auth/reset', reset);
    expect(mailer.sendMail.mock.calls.filter(([to, subject]) => to === email && subject.includes('reset'))).toHaveLength(1);
    expect((await api('/auth/reset', reset)).status).toBe(400);
    // Every device was logged out, and only the new password works
    expect((await api('/profile/me', { token: account.token })).status).toBe(401);
    expect((await api('/auth/login', { method: 'POST', body: { username: account.name, password: account.password } })).status).toBe(401);
    await ok('/auth/login', { method: 'POST', body: { username: account.name, password } });
  });

  it('the links in the email end when the password or the address changes', async () => {
    const account = await member();
    const send = async (kind: 'reset' | 'verify', email = '') => {
      const token = randomBytes(32).toString('hex');
      await (kind === 'reset'
        ? pool.query("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [account.id, hashToken(token)])
        : pool.query("INSERT INTO email_verifications (user_id, email, token_hash, expires_at) VALUES ($1, $2, $3, now() + interval '1 day')", [account.id, email, hashToken(token)]));
      return token;
    };
    const statusOf = async (kind: 'reset' | 'verify', token: string) =>
      (await api(kind === 'reset' ? '/auth/reset' : '/auth/verify-email', { method: 'POST', body: { token, password: account.password } })).status;
    const strangers = `${newName().toLowerCase()}@example.com`;

    // Somebody who knows the password has asked for a link to an address of their own, and the owner changes the password
    let links = { reset: await send('reset'), verify: await send('verify', strangers) };
    const password = randomBytes(12).toString('hex');
    const { token, profile } = await ok('/profile/password', { method: 'POST', token: account.token, body: { password, currentPassword: account.password } });
    expect(profile.pendingEmail).toBeNull();
    expect([await statusOf('verify', links.verify), await statusOf('reset', links.reset)]).toEqual([400, 400]);

    // The same with a reset
    links = { reset: await send('reset'), verify: await send('verify', strangers) };
    expect([await statusOf('reset', links.reset), await statusOf('verify', links.verify)]).toEqual([200, 400]);
    expect((await api('/profile/me', { token })).status).toBe(401);

    // A reset link that went to the address used before
    links = { reset: await send('reset'), verify: await send('verify', `${newName().toLowerCase()}@example.com`) };
    expect([await statusOf('verify', links.verify), await statusOf('reset', links.reset)]).toEqual([200, 400]);
  });

  it('capital letters in the username do not matter when logging in', async () => {
    const account = await member();
    expect(account.name).not.toBe(account.name.toLowerCase());
    for (const username of [account.name, account.name.toLowerCase(), account.name.toUpperCase()]) {
      const { user } = await ok('/auth/login', { method: 'POST', body: { username, password: account.password } });
      expect(user).toMatchObject({ id: account.id, username: account.name });
    }
    // They still matter in the password
    expect((await api('/auth/login', { method: 'POST', body: { username: account.name, password: account.password.toUpperCase() } })).status).toBe(401);
    // Nobody else can have the same name in other letters
    expect((await api('/auth/guest', { method: 'POST', body: { username: account.name.toLowerCase() } })).status).toBe(409);
  });

  it('a login is renewed and ended, and a guest becomes a member', async () => {
    const visitor = await guest();
    const renewed = (await ok('/auth/refresh', { method: 'POST', token: visitor.token })).token as string;
    const password = randomBytes(12).toString('hex');
    const { token, profile } = await ok('/profile/password', { method: 'POST', token: renewed, body: { password } });
    expect(profile.isGuest).toBe(false);
    expect((await api('/profile/me', { token: renewed })).status).toBe(401);
    const other = (await ok('/auth/login', { method: 'POST', body: { username: visitor.name, password } })).token as string;
    await ok('/auth/logout', { method: 'POST', token });
    expect((await api('/auth/refresh', { method: 'POST', token })).status).toBe(401);
    // The other device stays logged in
    await ok('/profile/me', { method: 'PATCH', token: other, body: { bio: 'Hello', avatarEmoji: null } });
    expect((await ok('/profile/friend-code', { method: 'POST', token: other })).friendCode).toMatch(/\w{3}/);
  });

  it('a puppet is saved, changed and taken away', async () => {
    const { token } = await member();
    const puppet = async () => (await ok('/profile/me', { token })).profile.puppet as string | null;
    expect(await puppet()).toBeNull();
    for (const look of [writeLook(DEFAULT_LOOK), writeLook({ ...DEFAULT_LOOK, hat: 'wizard', height: 5 }), null]) {
      const { profile } = await ok('/profile/me', { method: 'PATCH', token, body: { puppet: look } });
      expect(profile.puppet).toBe(look);
      expect(await puppet()).toBe(look);
    }
  });

  it('feedback is deleted with the account', async () => {
    const account = await member();
    const message = `Feedback ${newName()}`;
    await ok('/feedback', { method: 'POST', token: account.token, body: { category: 'idea', message, page: '/profile' } });
    const saved = async () => (await pool.query('SELECT user_id FROM feedback WHERE message = $1', [message])).rows;
    expect(await saved()).toEqual([{ user_id: account.id }]);
    await ok('/profile/me', { method: 'DELETE', token: account.token, body: { currentPassword: account.password } });
    expect(await saved()).toEqual([]);
  });
});

describe('the upkeep in a real database', () => {
  it('deletes a guest who has been away for 90 days, but not a member', async () => {
    const [visitor, account] = [await guest(), await member()];
    await pool.query("UPDATE users SET last_active_at = now() - interval '91 days' WHERE id = ANY($1::int[])", [[visitor.id, account.id]]);
    await purgeUnusedGuests();
    await purgeGamesWithoutPlayers();
    const left = await pool.query('SELECT id FROM users WHERE id = ANY($1::int[])', [[visitor.id, account.id]]);
    expect(left.rows).toEqual([{ id: account.id }]);
  });

  it('counts the same fault of a browser in one row', async () => {
    const message = `Fault ${newName()}`;
    const fault = cleanFault({ kind: 'error', message, stack: 'at x (https://bowl.example/assets/a.js:1:2)', page: '/room/ABCD', version: 'abc1234' }, 'iPhone Safari');
    await saveFault(fault);
    await saveFault(fault);
    const { rows } = await pool.query('DELETE FROM client_faults WHERE message = $1 RETURNING count, page, places', [fault.message]);
    expect(rows).toEqual([{ count: 2, page: '/room/*', places: 'a.js:1:2' }]);
  });

  it('sends one alert in 6 hours', async () => {
    const before = new Date();
    for (let round = 0; round < 2; round++) {
      clearTrouble();
      for (let i = 0; i < 30; i++) countTrouble('login_failed');
      await vi.waitFor(async () => {
        const { rows } = await pool.query("SELECT 1 FROM security_events WHERE event = 'alert_sent' AND details->>'subject' = 'security' AND created_at > now() - interval '6 hours'");
        expect(rows).toHaveLength(1);
      }, { timeout: 5_000 });
    }
    await pool.query("DELETE FROM security_events WHERE event = 'alert_sent' AND created_at >= $1", [before]);
  });

  it('every hourly clean-up runs', async () => {
    await Promise.all([purgeExpiredSessions(), purgeExpiredVerifications(), purgeExpiredResets(), purgeOldSecurityEvents(), purgeOldFaults(), purgeOldRequests()]);
  });
});
