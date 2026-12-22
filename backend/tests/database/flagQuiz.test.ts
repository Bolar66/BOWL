import { describe, expect, it, vi } from 'vitest';
import { countryByCode, type Question } from '../../src/games/flags/quiz';
import { rooms as flagRooms } from '../../src/games/flags/rooms';
import { waitFor } from '../integration/helpers';
import { enter, member, ok, open, useRealServer, type Account } from './helpers';

// Short breaks; the players still have their full time to answer
vi.mock('../../src/games/flags/rooms', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/games/flags/rooms')>(), REVEAL_MS: 20, SOLO_REVEAL_MS: 20, FIRST_QUESTION_DELAY_MS: 20,
}));
useRealServer();

describe('the flag quiz in a real database', () => {
  it('a game between friends and one alone are in the statistics and the records', async () => {
    const [host, friend] = [await member(), await member()];
    const solve = (q: Question) => (q.kind === 'choice' || q.kind === 'flagChoice' ? q.options!.indexOf(q.code) : q.kind === 'trueFalse' ? q.claim === q.code : countryByCode(q.code).en);

    async function play(accounts: Account[], solo: boolean) {
      const players = await Promise.all(accounts.map(a => open(a, '/flags')));
      const { roomCode } = await players[0]!.emitWithAck('fq:create', { solo, level: 'tourist' });
      for (const socket of players) await enter(socket, 'fq', roomCode);
      const over = waitFor(players[0]!, 'fq:over', () => true, 40_000);
      // The first player knows everything and the other one nothing. The answers are read from the memory of the server.
      players.forEach((socket, i) => socket.on('fq:question', ({ index }: { index: number }) => {
        const q = flagRooms.get(roomCode)!.questions[index]!;
        const wrong = q.kind === 'trueFalse' ? q.claim !== q.code : q.kind === 'write' ? 'Nowhere' : q.options!.findIndex(c => c !== q.code);
        socket.emit('fq:answer', { index, value: i === 0 ? solve(q) : wrong });
      }));
      players[0]!.emit('fq:start', { settings: { count: 10 } });
      const result = await over;
      players.forEach(s => s.disconnect());
      return result;
    }

    const together = await play([host, friend], false);
    const alone = await play([host], true);
    expect(alone.newRecord).toBe(true);
    const flagStatsOf = async (who: Account, range: string) => (await ok(`/profile/me?range=${range}`, { token: who.token })).flagStats;
    await vi.waitFor(async () => expect((await flagStatsOf(host, 'all'))[0].games).toBe(2), { timeout: 5_000, interval: 200 });
    for (const range of ['all', 'last5', 'last20', '30d']) {
      expect((await flagStatsOf(host, range))[0]).toMatchObject({
        level: 'tourist', games: 2, multiGames: 1, wins: 1, correct: 20, questions: 20, bestSolo: alone.standings[0].score, avgAnswerMs: expect.any(Number),
      });
      expect((await flagStatsOf(friend, range))[0]).toMatchObject({ games: 1, multiGames: 1, wins: 0, correct: 0, bestSolo: null });
    }
    expect(together.standings.map((s: { placement: number }) => s.placement)).toEqual([1, 2]);
    expect((await ok('/flags/records?level=tourist&count=10', { token: host.token })).records).toEqual([
      expect.objectContaining({ userId: host.id, best: alone.standings[0].score, isMe: true }),
    ]);
  });
});
