import { beforeAll, describe, expect, it, vi } from 'vitest';
import { pool } from '../../src/db/pool';
import { solutionOf } from '../../src/games/trivia/kinds';
import { rooms as triviaRooms } from '../../src/games/trivia/rooms';
import { loadPast } from '../../src/games/trivia/stories';
import { TIMING } from '../../src/games/trivia/timing';
import { waitFor } from '../integration/helpers';
import { enter, guest, member, ok, open, useRealServer, type Account } from './helpers';

useRealServer();
beforeAll(() => {
  Object.assign(TIMING, {
    start: 30, again: 30, soloStart: 30, picked: 10, raised: 10, readingPace: 0, allAnswered: 10, revealPace: 0.005, grace: 40,
    openingIntro: { guess: 0, buzzer: 0, luck: 0 }, order: { guess: 10, buzzer: 10, luck: 10 }, rules: 0, secretRules: 0,
    look: 0, guess: 20, green: [5, 10], press: 20, luck: 20, earnedChips: 20, secretChips: 20, lastSecrets: 20,
  });
});

describe('the trivia show in a real database', () => {
  it('a game between friends and one alone are stored, and the questions are remembered', async () => {
    const [host, friend] = [await member(), await guest()];

    async function play(accounts: Account[], solo: boolean) {
      const players = await Promise.all(accounts.map(a => open(a, '/trivia')));
      const { roomCode } = await players[0]!.emitWithAck('tv:create', { solo });
      for (const socket of players) await enter(socket, 'tv', roomCode);
      const over = waitFor(players[0]!, 'tv:over', () => true, 40_000);
      players.forEach((socket, i) => {
        socket.on('tv:topics', (offer: { topics: string[] }) => socket.emit('tv:pickTopic', { topic: offer.topics[0] }));
        socket.on('tv:question', ({ index }: { index: number }) => {
          const { question, options } = triviaRooms.get(roomCode)!.rounds[index]!;
          // The first player knows everything. The other one does not answer, so the time runs out in the server.
          if (i === 0) socket.emit('tv:answer', { index, value: solutionOf(question, options) });
        });
      });
      for (const kind of Object.keys(TIMING.answer) as (keyof typeof TIMING.answer)[]) TIMING.answer[kind] = 150;
      players[0]!.emit('tv:start', { settings: { count: 10 } });
      const result = await over;
      players.forEach(s => s.disconnect());
      return result;
    }

    await play([host, friend], false);
    const first = await play([host], true);
    expect(first.newRecord).toBe(true);
    const gamesOf = async (who: Account) => (await pool.query(
      `SELECT g.solo, g.question_count, g.winner_user_id, p.correct, p.answered, p.placement, p.score
         FROM trivia_game_players p JOIN trivia_games g ON g.id = p.game_id WHERE p.user_id = $1 ORDER BY g.id`, [who.id]
    )).rows;
    await vi.waitFor(async () => expect(await gamesOf(host)).toHaveLength(2), { timeout: 5_000, interval: 200 });
    expect(await gamesOf(host)).toEqual([
      expect.objectContaining({ solo: false, question_count: 10, winner_user_id: host.id, correct: 10, answered: 10, placement: 1 }),
      expect.objectContaining({ solo: true, question_count: 10, winner_user_id: null, correct: 10, placement: 1, score: first.standings[0].score }),
    ]);
    expect(await gamesOf(friend)).toEqual([expect.objectContaining({ correct: 0, answered: 0, placement: 2, score: 0 })]);
    // The same results in the profile, and in the comparison of friends
    for (const range of ['all', 'last5', 'last20', '30d']) {
      const { triviaStats } = await ok(`/profile/me?range=${range}`, { token: host.token });
      expect(triviaStats).toHaveLength(2);
      expect(triviaStats).toEqual(expect.arrayContaining([
        { game: 'pots', soloCount: null, games: 1, wins: 1, correct: 10, questions: 10, answered: 10, answerMs: expect.any(Number), best: expect.any(Number) },
        { game: 'pots', soloCount: 10, games: 1, wins: 0, correct: 10, questions: 10, answered: 10, answerMs: expect.any(Number), best: first.standings[0].score },
      ]));
    }
    await pool.query("INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'accepted')", [host.id, friend.id]);
    expect(await ok(`/friends/${friend.id}/profile`, { token: host.token })).toMatchObject({
      triviaHeadToHead: { games: 1, myWins: 1, theirWins: 0 }, triviaStats: [{ game: 'pots', soloCount: null, games: 1, wins: 0, correct: 0, answered: 0, best: 0 }],
    });
    expect((await ok('/trivia/records?count=10', { token: host.token })).records[0]).toMatchObject({ userId: host.id, best: first.standings[0].score, isMe: true });
    // What the host remembers of them, from the newest game to the oldest
    expect(await loadPast([host.id, friend.id])).toEqual([
      { solo: true, players: new Map([[host.id, { placement: 1, score: first.standings[0].score }]]) },
      { solo: false, players: new Map([[host.id, { placement: 1, score: expect.any(Number) }], [friend.id, { placement: 2, score: 0 }]]) },
    ]);
    // Nobody got the same question twice, although there were two games
    const seen = await pool.query('SELECT COUNT(*)::int AS questions, SUM(times)::int AS times FROM trivia_seen WHERE user_id = $1', [host.id]);
    expect(seen.rows[0]).toEqual({ questions: 20, times: 20 });
  });

  it('Ten Bowls alone: the records and the statistics are kept apart from the show with the pots', async () => {
    Object.assign(TIMING, { ten: { first: 5_000, turn: 5_000, after: { right: 5, wrong: 5, stop: 5, slow: 5 } } });
    const player = await member();
    const socket = await open(player, '/trivia');
    const { roomCode } = await socket.emitWithAck('tv:create', { solo: true });
    await enter(socket, 'tv', roomCode);
    const over = waitFor(socket, 'tv:over', () => true, 40_000);
    // Two right ones and a stop at every table: 20 + 30 points
    socket.on('tv:table', ({ what, table }: { what: string; table: { turn: number; opened: unknown[] } }) => {
      if (what !== 'new' && what !== 'turn') return;
      const { tables, index } = triviaRooms.get(roomCode)!;
      const { options, question, opened } = tables[index]!;
      if (table.opened.length === 2) socket.emit('tv:stop', { turn: table.turn });
      else socket.emit('tv:open', { turn: table.turn, option: options.findIndex((o, i) => question.right.includes(o) && !opened.some(b => b.option === i)) });
    });
    socket.emit('tv:start', { settings: { game: 'ten', count: 3 } });
    const result = await over;
    socket.disconnect();
    expect(result).toMatchObject({ game: 'ten', newRecord: true, standings: [{ score: 150 }] });
    await vi.waitFor(async () => {
      const { triviaStats } = await ok('/profile/me?range=all', { token: player.token });
      expect(triviaStats).toEqual([{ game: 'ten', soloCount: 3, games: 1, wins: 0, correct: 6, questions: 6, answered: 6, answerMs: expect.any(Number), best: 150 }]);
    }, { timeout: 5_000, interval: 200 });
    const mine = async (query: string) => (await ok(`/trivia/records?${query}`, { token: player.token })).records.find((r: { isMe: boolean }) => r.isMe);
    expect(await mine('game=ten&count=3')).toMatchObject({ best: 150 });
    expect(await mine('game=ten&count=5')).toBeUndefined();
    expect(await mine('count=10')).toBeUndefined();
    const seen = await pool.query("SELECT COUNT(*)::int AS tables FROM trivia_seen WHERE user_id = $1 AND question_id LIKE 'ten-%'", [player.id]);
    expect(seen.rows[0]).toEqual({ tables: 3 });
  });
});
