import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameRow, finalizeGame, markGameStarted, saveRound } from '../../src/db/gameQueries';
import { pool } from '../../src/db/pool';
import { getHeadToHead, getUserStats } from '../../src/db/statsQueries';
import { saveGame as saveFlagGame } from '../../src/games/flags/records';
import { saveGame as saveTriviaGame } from '../../src/games/trivia/records';
import { generateRoomCode } from '../../src/utils/roomCode';
import { guest, useRealServer } from './helpers';

vi.mock('../../src/utils/roomCode', async original => {
  const actual = await original<typeof import('../../src/utils/roomCode')>();
  return { ...actual, generateRoomCode: vi.fn(actual.generateRoomCode) };
});

useRealServer();

const BOT = -1;
const games: number[] = [];
const newGame = async (host: number, players: number[]) => {
  const game = await createGameRow('classic', 2, host, players);
  games.push(game.id);
  return game;
};
const rows = async (sql: string, ...values: unknown[]) => (await pool.query(sql, values)).rows;
const playersOf = (gameId: number) => rows('SELECT user_id, wins FROM game_players WHERE game_id = $1 ORDER BY user_id', gameId);
// An account that was deleted in the middle of a game
const deleted = async () => { const { id } = await guest(); await pool.query('DELETE FROM users WHERE id = $1', [id]); return id; };

afterEach(async () => { await pool.query('DELETE FROM games WHERE id = ANY($1::int[])', [games.splice(0)]); });

describe('saving a game in a real database', () => {
  it('the results of the others are saved, although one player has deleted the account and one is a bot', async () => {
    const [me, friend, gone] = [(await guest()).id, (await guest()).id, await deleted()];
    const { id } = await newGame(me, [me]);
    await markGameStarted(id, [me, friend, gone, BOT], 'extended', 3);
    expect(await playersOf(id)).toEqual([{ user_id: me, wins: 0 }, { user_id: friend, wins: 0 }]);

    const pick = (userId: number, symbol: string | null, outcome: 'win' | 'loss') => ({ userId, symbol, isBot: userId === BOT, outcome });
    await saveRound(id, 1, [pick(me, 'rock', 'win'), pick(friend, null, 'loss'), pick(gone, 'paper', 'loss'), pick(BOT, 'paper', 'loss')]);
    expect(await rows('SELECT p.user_id, p.symbol, p.outcome FROM round_picks p JOIN rounds r ON r.id = p.round_id WHERE r.game_id = $1', id))
      .toEqual([{ user_id: me, symbol: 'rock', outcome: 'win' }]);

    const one = { count: 2, wins: 1, losses: 1, draws: 0 };
    const symbols: Parameters<typeof finalizeGame>[3] = { [me]: { rock: one, lizard: one }, [friend]: { spock: one }, [gone]: { paper: one }, [BOT]: { paper: one } };
    for (let i = 0; i < 2; i++) await finalizeGame(id, 'extended', [{ userId: me, wins: 1 }, { userId: friend, wins: 3 }, { userId: BOT, wins: 0 }], symbols, gone);
    expect(await playersOf(id)).toEqual([{ user_id: me, wins: 1 }, { user_id: friend, wins: 3 }]);
    expect(await rows('SELECT status, mode, wins_required, winner_user_id FROM games WHERE id = $1', id))
      .toEqual([{ status: 'finished', mode: 'extended', wins_required: 3, winner_user_id: null }]);
    expect(await rows('SELECT user_id, symbol, count, wins, losses, vs_bots FROM stats WHERE user_id = ANY($1) ORDER BY user_id, symbol', [me, friend, gone])).toEqual([
      { user_id: me, symbol: 'lizard', count: 4, wins: 2, losses: 2, vs_bots: false },
      { user_id: me, symbol: 'rock', count: 4, wins: 2, losses: 2, vs_bots: false },
      { user_id: friend, symbol: 'spock', count: 4, wins: 2, losses: 2, vs_bots: false },
    ]);
  });

  it('a game against bots is counted as one', async () => {
    const me = (await guest()).id;
    const { id } = await newGame(me, [me, BOT]);
    await finalizeGame(id, 'classic', [{ userId: me, wins: 2 }, { userId: BOT, wins: 0 }], { [me]: { rock: { count: 2, wins: 2, losses: 0, draws: 0 } } }, me);
    expect(await rows('SELECT vs_bots FROM stats WHERE user_id = $1', me)).toEqual([{ vs_bots: true }]);
    expect(await rows('SELECT winner_user_id FROM games WHERE id = $1', id)).toEqual([{ winner_user_id: me }]);
    // Nobody picked anything: the game still ends
    const idle = await newGame(me, [me, BOT]);
    await finalizeGame(idle.id, 'classic', [{ userId: me, wins: 0 }], {}, BOT);
    expect(await rows('SELECT status, winner_user_id FROM games WHERE id = $1', idle.id)).toEqual([{ status: 'finished', winner_user_id: null }]);
  });

  it('a deciding round that a bot won is not a win, although the player reached the target too', async () => {
    const [me, friend] = [(await guest()).id, (await guest()).id];
    const lost = await newGame(me, [me, friend, BOT]);
    await finalizeGame(lost.id, 'classic', [{ userId: me, wins: 2 }, { userId: friend, wins: 0 }, { userId: BOT, wins: 3 }], {}, BOT);
    const won = await newGame(me, [me, friend, BOT]);
    await finalizeGame(won.id, 'classic', [{ userId: me, wins: 3 }, { userId: friend, wins: 0 }, { userId: BOT, wins: 2 }], {}, me);
    const stats = await getUserStats(me, 'all', { includeOpponents: false });
    expect(stats.games).toEqual([{ mode: 'classic', vsBots: false, games: 2, wins: 1, roundWins: 5 }]);
    expect(stats.recent.map(g => [g.id, g.won])).toEqual([[won.id, true], [lost.id, false]]);
    expect(await getHeadToHead(me, friend)).toEqual({ games: 2, myWins: 1, theirWins: 0 });
  });

  it('a fault in the middle leaves nothing behind', async () => {
    const me = (await guest()).id;
    const { id } = await newGame(me, [me]);
    await expect(saveRound(id, 1, [{ userId: me, symbol: 'rock', isBot: false, outcome: 'too long' as 'win' }])).rejects.toThrow();
    expect(await rows('SELECT 1 FROM rounds WHERE game_id = $1', id)).toEqual([]);
    await expect(finalizeGame(id, 'x'.repeat(30), [{ userId: me, wins: 2 }], { [me]: { rock: { count: 1, wins: 1, losses: 0, draws: 0 } } }, me)).rejects.toThrow();
    expect(await rows('SELECT status FROM games WHERE id = $1', id)).toEqual([{ status: 'lobby' }]);
    expect(await playersOf(id)).toEqual([{ user_id: me, wins: 0 }]);
  });

  it('a room code that an old game has had is not given again', async () => {
    const me = (await guest()).id;
    const old = await newGame(me, [me]);
    await pool.query("UPDATE games SET status = 'finished' WHERE id = $1", [old.id]);
    vi.mocked(generateRoomCode).mockReturnValueOnce(old.roomCode);
    const next = await newGame(me, [me]);
    expect(next.roomCode).not.toBe(old.roomCode);
    expect(await playersOf(next.id)).toEqual([{ user_id: me, wins: 0 }]);
  });

  it('the quizzes are saved without the deleted account, also when it won', async () => {
    const [me, gone] = [(await guest()).id, await deleted()];
    const result = (userId: number, placement: number) => ({ userId, score: 100, correct: 3, half: 1, closest: 1, answered: 5, answerMs: 9_000, placement });
    await saveFlagGame({ roomCode: 'DBTS', level: 'easy', count: 5, solo: false, winnerId: gone }, [result(gone, 1), result(me, 2)]);
    await saveTriviaGame({ roomCode: 'DBTS', game: 'pots', count: 5, solo: false, winnerId: gone }, [result(gone, 1), result(me, 2)]);
    for (const game of ['flag', 'trivia']) {
      expect(await rows(
        `SELECT p.user_id, p.score, p.correct, p.answered, p.answer_ms::int, p.placement, g.winner_user_id
           FROM ${game}_game_players p JOIN ${game}_games g ON g.id = p.game_id WHERE g.room_code = 'DBTS' AND p.user_id = $1`, me,
      )).toEqual([{ user_id: me, score: 100, correct: 3, answered: 5, answer_ms: 9_000, placement: 2, winner_user_id: null }]);
      await pool.query(`DELETE FROM ${game}_games g USING ${game}_game_players p WHERE p.game_id = g.id AND p.user_id = $1`, [me]);
    }
  });
});
