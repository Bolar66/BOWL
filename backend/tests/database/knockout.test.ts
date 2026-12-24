import { describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import { playersOf, sideOf } from '../../../shared/knockout';
import { TIMING } from '../../src/games/knockout/clock';
import type { roomInfo } from '../../src/games/knockout/rooms';
import { pool } from '../../src/db/pool';
import { waitFor } from '../integration/helpers';
import { enter, guest, ok, open, useRealServer, type Account } from './helpers';

useRealServer();
type Info = ReturnType<typeof roomInfo>;

// Everybody watching guesses side 0, and side 0 wins every match with rock
async function playCup(accounts: Account[], bots: number) {
  Object.assign(TIMING, { draw: 20, drawEach: 1, look: 40, guessed: 20, settle: 5, bots: 20, drawn: 20, won: 20, through: 20, champion: 20 });
  const sockets: Socket[] = await Promise.all(accounts.map(a => open(a, '/knockout')));
  const { roomCode } = await sockets[0]!.emitWithAck('ko:create', {});
  for (const socket of sockets) await enter(socket, 'ko', roomCode);
  for (let i = 0; i < bots; i++) sockets[0]!.emit('ko:addBot');
  sockets.forEach((socket, i) => socket.on('ko:room', ({ phase, cup }: Info) => {
    const { match, round, bracket, picked } = cup;
    if (match === null) return;
    const side = sideOf(bracket, match, accounts[i]!.id);
    if (phase === 'break' && side === null && !cup.guessed.includes(accounts[i]!.id)) socket.emit('ko:guess', { match, side: 0 });
    if (phase === 'pick' && side !== null && !picked[side]) socket.emit('ko:pick', { match, round, symbol: side === 0 ? 'rock' : 'scissors' });
  }));
  const over = waitFor<Info>(sockets[0]!, 'ko:room', info => info.phase === 'over', 20_000);
  sockets[0]!.emit('ko:start', { settings: { wins: 1, mode: 'classic' } });
  return { roomCode, over: await over };
}
const saved = (roomCode: string) => pool.query(
  `SELECT g.mode, g.wins_required, g.players, g.winner_user_id, p.user_id, p.placement, p.matches_won, p.guesses, p.guesses_right
     FROM knockout_games g JOIN knockout_game_players p ON p.game_id = g.id WHERE g.room_code = $1 ORDER BY p.placement, p.user_id`, [roomCode]
).then(r => r.rows);

describe('a knockout cup in a real database', () => {
  it('the result and the guesses are saved, and the profile adds them up', async () => {
    const accounts = [await guest(), await guest(), await guest()];
    const { roomCode, over } = await playCup(accounts, 0);
    const champion = over.cup.bracket[1]!;
    await expect.poll(() => saved(roomCode)).toHaveLength(3);
    const rows = await saved(roomCode);
    expect(rows[0]).toMatchObject({ mode: 'classic', wins_required: 1, players: 3, winner_user_id: champion, user_id: champion, placement: 1 });
    expect(rows.map(r => r.placement)).toEqual([1, 2, 3]);
    // Side 0 won both matches, and each match had one watcher, who guessed it
    expect(rows.reduce((sum, r) => sum + r.guesses, 0)).toBe(2);
    expect(rows.every(r => r.guesses === r.guesses_right)).toBe(true);
    expect(playersOf(over.cup.bracket, 1)[0]).toBe(champion);

    const winner = accounts.find(a => a.id === champion)!;
    const mine = rows[0];
    for (const range of ['all', 'last5', 'last20', '30d']) {
      const { stats } = await ok(`/profile/me?range=${range}`, { token: winner.token });
      expect(stats.knockout).toEqual({ cups: 1, won: 1, guesses: mine.guesses, right: mine.guesses_right });
    }
    // The cup stays for the others when the winner deletes the account
    await pool.query('DELETE FROM users WHERE id = $1', [champion]);
    const left = await saved(roomCode);
    expect(left).toHaveLength(2);
    expect(left[0]).toMatchObject({ winner_user_id: null, placement: 2 });
  });

  it('the bots are counted but not saved, and a new player has no cups', async () => {
    const [me, stranger] = [await guest(), await guest()];
    const { roomCode } = await playCup([me], 4);
    await expect.poll(() => saved(roomCode)).toHaveLength(1);
    expect((await saved(roomCode))[0]).toMatchObject({ user_id: me.id, players: 5 });
    expect((await ok('/profile/me', { token: stranger.token })).stats.knockout).toEqual({ cups: 0, won: 0, guesses: 0, right: 0 });
  });
});
