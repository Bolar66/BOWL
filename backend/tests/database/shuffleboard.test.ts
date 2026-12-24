import { describe, expect, it } from 'vitest';
import { speedFor, throwOf } from '../../../shared/shuffleboard';
import { rooms } from '../../src/games/shuffleboard/rooms';
import { pool } from '../../src/db/pool';
import { waitFor } from '../integration/helpers';
import { enter, guest, open, useRealServer, type Account } from './helpers';

useRealServer();

// Side 0, the host, puts weights near the end, and the other side only short of the first line
async function playGame(host: Account, friend: Account | null) {
  const sockets = await Promise.all([host, ...(friend ? [friend] : [])].map(a => open(a, '/shuffleboard')));
  const { roomCode } = await sockets[0]!.emitWithAck('sb:create', { solo: !friend });
  for (const socket of sockets) await enter(socket, 'sb', roomCode);
  const over = waitFor(sockets[0]!, 'sb:over', () => true, 20_000);
  const begun = waitFor(sockets[0]!, 'sb:started');
  sockets[0]!.emit('sb:start', { settings: { target: 7, level: 'fair' } });
  await begun;
  const room = rooms.get(roomCode)!;
  while (room.phase === 'playing') {
    const { index, team, stones } = room.table;
    const near = throwOf(-1.5 + (stones.length % 8) * 0.4, 5, 0, speedFor(21.5), 0);
    sockets[team]?.emit('sb:throw', { index, shot: team === 0 ? near : throwOf(0, 5, 0, speedFor(8), 0) });
    await expect.poll(() => room.table.index !== index || room.phase !== 'playing', { interval: 5 }).toBe(true);
  }
  return { roomCode, over: await over };
}
const saved = async (roomCode: string, who: Account) => {
  const query = () => pool.query(
    `SELECT g.target, g.solo, g.bot_level, g.winner_user_id, g.rounds, p.points, p.best_round, p.knocked_off, p.hangers, p.placement
       FROM shuffleboard_game_players p JOIN shuffleboard_games g ON g.id = p.game_id WHERE p.user_id = $1 AND g.room_code = $2`, [who.id, roomCode]
  ).then(r => r.rows[0]);
  await expect.poll(query).toBeTruthy();
  return query();
};

describe('shuffleboard in a real database', () => {
  it('the result of a game between friends is saved for both, and it stays when one of them deletes the account', async () => {
    const [host, friend] = [await guest(), await guest()];
    const { roomCode, over } = await playGame(host, friend);
    expect(over.winner).toBe(0);
    const { rounds, score: [points], tally: [{ best }] } = over;
    expect(await saved(roomCode, host)).toEqual({ target: 7, solo: false, bot_level: null, winner_user_id: host.id, rounds, points, best_round: best, knocked_off: 0, hangers: 0, placement: 1 });
    expect(await saved(roomCode, friend)).toMatchObject({ winner_user_id: host.id, points: 0, best_round: 0, placement: 2 });
    await pool.query('DELETE FROM users WHERE id = $1', [host.id]);
    expect(await saved(roomCode, friend)).toMatchObject({ winner_user_id: null, placement: 2 });
  });

  it('a game against Otto tells how well it played', async () => {
    const me = await guest();
    const { roomCode, over } = await playGame(me, null);
    expect(await saved(roomCode, me)).toMatchObject({ solo: true, bot_level: 'fair', winner_user_id: over.winner === 0 ? me.id : null, placement: over.winner === 0 ? 1 : 2 });
  });
});
