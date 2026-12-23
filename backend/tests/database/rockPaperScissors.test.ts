import { describe, expect, it, vi } from 'vitest';
import { GRACE } from '../../src/games/kpsl/rounds';
import { waitFor } from '../integration/helpers';
import { api, guest, member, ok, open, useRealServer, type Account } from './helpers';

useRealServer();

describe('rock-paper-scissors in a real database', () => {
  it('a game between friends is in the statistics of both, also after the host has deleted the account', async () => {
    const [host, friend] = [await guest(), await member()];
    const { game } = await ok('/games', { method: 'POST', token: host.token, body: { mode: 'classic', winsRequired: 2 } });
    const roomCode = game.room_code as string;
    await ok(`/games/${roomCode}/join`, { method: 'POST', token: friend.token });
    const players = [await open(host), await open(friend)];
    for (const socket of players) {
      const state = waitFor(socket, 'room:state');
      socket.emit('room:join', { roomCode });
      await state;
    }
    const over = waitFor(players[0]!, 'game:over', () => true, 40_000);
    players[0]!.on('ready:check', () => players.forEach(s => s.emit('ready:submit', { roomCode })));
    // The host wins both rounds
    players.forEach((socket, i) => socket.on('round:start', () => socket.emit('pick:submit', { roomCode, symbol: i === 0 ? 'rock' : 'scissors' })));
    players[0]!.emit('game:start', { roomCode, mode: 'classic', winsRequired: 2, speed: 'fast', roundGap: 2, firstRoundSeconds: 5, laterRoundSeconds: 3 });
    expect((await over).winner).toBe(host.name);

    // Saving goes on after the players have been told
    const statsOf = async (who: Account, range = 'all') => (await ok(`/profile/me?range=${range}`, { token: who.token })).stats;
    await vi.waitFor(async () => expect((await statsOf(host)).symbols).toHaveLength(1), { timeout: 5_000, interval: 200 });
    for (const range of ['all', 'last5', 'last20', '30d']) {
      const [won, lost] = [await statsOf(host, range), await statsOf(friend, range)];
      expect(won.games).toEqual([{ mode: 'classic', vsBots: false, games: 1, wins: 1, roundWins: 2 }]);
      expect(won.symbols).toEqual([{ mode: 'classic', vsBots: false, symbol: 'rock', count: 2, wins: 2, losses: 0, draws: 0, decided: 2 }]);
      expect(won.opponents).toEqual([{ mode: 'classic', username: friend.name, games: 1, wins: 1 }]);
      expect(lost.games[0]).toMatchObject({ games: 1, wins: 0, roundWins: 0 });
      expect(lost.recent[0]).toMatchObject({ won: false, winner: host.name, winsRequired: 2 });
    }

    // The history of the other player does not disappear with the account of the host
    await ok('/profile/me', { method: 'DELETE', token: host.token, body: {} });
    const left = await statsOf(friend);
    expect(left.recent[0]).toMatchObject({ winner: null, won: false, winsRequired: 2 });
    expect((await api('/profile/me', { token: host.token })).status).toBe(401);
  });

  it('a game that a player was not in is not saved for them, although a bot plays it with their name', async () => {
    const [host, friend] = [await guest(), await member()];
    const { game } = await ok('/games', { method: 'POST', token: host.token, body: { mode: 'classic', winsRequired: 1 } });
    const roomCode = game.room_code as string;
    const enter = async (who: Account) => {
      await ok(`/games/${roomCode}/join`, { method: 'POST', token: who.token });
      const socket = await open(who);
      const state = waitFor(socket, 'room:state');
      socket.emit('room:join', { roomCode });
      await state;
      return socket;
    };
    const me = await enter(host);
    me.on('round:start', () => me.emit('pick:submit', { roomCode, symbol: 'rock' }));
    me.on('ready:check', () => me.emit('ready:submit', { roomCode }));
    const start = () => me.emit('game:start', { roomCode, mode: 'classic', winsRequired: 1, speed: 'fast', roundGap: 2, firstRoundSeconds: 5, laterRoundSeconds: 3 });
    const gamesOf = async (who: Account) => (await ok('/profile/me?range=all', { token: who.token })).stats;
    const count = (stats: { games: { games: number }[] }) => stats.games.reduce((sum, g) => sum + g.games, 0);
    const over = async (games: number) => {
      await waitFor(me, 'game:over', () => true, 60_000);
      await vi.waitFor(async () => expect(count(await gamesOf(host))).toBe(games), { timeout: 5_000, interval: 200 });
    };

    // The friend leaves before the start, and the host plays against a bot
    (await enter(friend)).emit('room:leave', { roomCode });
    await waitFor(me, 'room:players', d => d.players.length === 1);
    me.emit('room:addBot', { roomCode });
    const bot = (await waitFor(me, 'room:players', d => d.players.length === 2)).players[1];
    start();
    await over(1);
    expect(count(await gamesOf(friend))).toBe(0);
    expect((await gamesOf(host)).games).toMatchObject([{ vsBots: true, games: 1 }]);

    // In the next game the connection of the friend is lost, and a bot goes on in their place
    const reset = waitFor(me, 'game:reset');
    me.emit('game:replay', { roomCode, autoStart: false });
    me.emit('room:removeBot', { roomCode, userId: bot.userId });
    await reset;
    const lost = await enter(friend);
    const grace = { ...GRACE };
    Object.assign(GRACE, { pauseMs: 50, returnMs: 150 });
    try {
      const checked = waitFor(me, 'ready:check');
      start();
      await checked;
      lost.disconnect();
      await over(2);
      // The friend was in this game, but the hands were picked by the bot
      const stats = await gamesOf(friend);
      expect([count(stats), stats.symbols]).toEqual([1, []]);

      // The friend is not here for the rematch
      me.emit('game:replay', { roomCode, autoStart: true, mode: 'classic', winsRequired: 1 });
      await over(3);
      expect(count(await gamesOf(friend))).toBe(1);
      expect((await gamesOf(host)).games).toEqual(expect.arrayContaining([expect.objectContaining({ vsBots: true, games: 2 }), expect.objectContaining({ vsBots: false, games: 1 })]));
    } finally {
      Object.assign(GRACE, grace);
    }

    // The host can also remove the bot that has the place of the friend
    me.emit('game:replay', { roomCode, autoStart: false });
    me.emit('room:removeBot', { roomCode, userId: friend.id });
    await waitFor(me, 'room:players', d => d.players.length === 1);
  });
});
