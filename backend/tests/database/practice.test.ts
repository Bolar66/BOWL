import { expect, it } from 'vitest';
import { PRACTICE_ROUNDS, styleOf } from '../../../shared/mind';
import { latestMoves, playPractice, startPractice } from '../../src/games/kpsl/practice';
import { pool } from '../../src/db/pool';
import { guest, useRealServer } from './helpers';

useRealServer();

it('a practice game is saved for the best result and for the playing style, and it goes away with the account', async () => {
  const me = await guest();
  const { game, best } = await startPractice(me.id);
  expect(best).toBeNull();
  for (let round = 1; round <= PRACTICE_ROUNDS; round++) await playPractice(me.id, game, round, 'rock');
  const next = await startPractice(me.id);
  expect(next.best!.lost).toBeGreaterThan(next.best!.won);
  const moves = await latestMoves(me.id);
  expect(moves.map(g => g.length)).toEqual([PRACTICE_ROUNDS]);
  expect(styleOf(moves).habits[0]).toMatchObject({ what: 'favourite', hand: 'rock', share: 1 });
  await pool.query('DELETE FROM users WHERE id = $1', [me.id]);
  expect(await latestMoves(me.id)).toEqual([]);
});

it('real games against others count too, one list of hands for each game', async () => {
  const me = await guest();
  const ids: number[] = [];
  // Real codes are in capital letters, so these are never in anybody's way
  for (const [n, mode] of ['classic', 'classic', 'extended'].entries()) {
    const { rows: [g] } = await pool.query(`INSERT INTO games (room_code, status, mode) VALUES ($1, 'finished', $2) RETURNING id`, [`tst${n}`, mode]);
    ids.push(g.id);
    for (const [i, symbol] of ['rock', 'paper'].entries()) {
      const { rows: [r] } = await pool.query('INSERT INTO rounds (game_id, round_number) VALUES ($1, $2) RETURNING id', [g.id, i + 1]);
      await pool.query(`INSERT INTO round_picks (round_id, user_id, symbol, outcome, is_bot_pick) VALUES ($1, $2, $3, 'win', false)`, [r.id, me.id, symbol]);
    }
  }
  try {
    const hands = (await latestMoves(me.id)).map(g => g.map(m => m.hand));
    expect(hands).toEqual([['rock', 'paper'], ['rock', 'paper']]);
  } finally {
    await pool.query('DELETE FROM games WHERE id = ANY($1)', [ids]);
  }
});
