import { describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import { TIMING } from '../../src/games/lastCard/clock';
import type { roomInfo } from '../../src/games/lastCard/rooms';
import { pool } from '../../src/db/pool';
import { waitFor } from '../integration/helpers';
import { enter, guest, ok, open, useRealServer, type Account } from './helpers';

useRealServer();
type Info = ReturnType<typeof roomInfo>;

// Nobody does anything, so the game plays the cards of everybody
async function playGame(accounts: Account[], bots: number, target = 0) {
  const show = Object.fromEntries(Object.keys(TIMING.show).map(kind => [kind, 0]));
  Object.assign(TIMING, { deal: 10, dealEach: 0, turn: 1, away: 1, bot: 1, botMore: 1, notice: 2, round: 10, last: 10, show });
  const sockets: Socket[] = await Promise.all(accounts.map(a => open(a, '/last-card')));
  const { roomCode } = await sockets[0]!.emitWithAck('lc:create', {});
  for (const socket of sockets) await enter(socket, 'lc', roomCode);
  for (let i = 0; i < bots; i++) sockets[0]!.emit('lc:addBot');
  const over = waitFor<Info>(sockets[0]!, 'lc:room', info => info.phase === 'over', 30_000);
  sockets[0]!.emit('lc:start', { settings: { target } });
  return { roomCode, over: await over };
}
const saved = (roomCode: string) => pool.query(
  `SELECT g.target, g.stacking, g.rounds, g.players, g.winner_user_id, p.user_id, p.placement, p.points, p.rounds_won
     FROM last_card_games g JOIN last_card_game_players p ON p.game_id = g.id WHERE g.room_code = $1 ORDER BY p.placement, p.user_id`, [roomCode]
).then(r => r.rows);

describe('Last Card in a real database', () => {
  it('a game with friends is saved, and the profile adds it up', async () => {
    const accounts = [await guest(), await guest()];
    const { roomCode, over } = await playGame(accounts, 0, 200);
    await expect.poll(() => saved(roomCode)).toHaveLength(2);
    const [first, second] = await saved(roomCode);
    const { scores, won, round } = over.game!;
    expect(first).toEqual({
      target: 200, stacking: false, rounds: round, players: 2, winner_user_id: first.user_id, user_id: first.user_id, placement: 1,
      points: scores[first.user_id], rounds_won: won[first.user_id],
    });
    expect(second).toMatchObject({ placement: 2, points: scores[second.user_id], rounds_won: won[second.user_id] });

    const winner = accounts.find(a => a.id === first.user_id)!;
    for (const range of ['all', 'last5', 'last20', '30d']) {
      const { lastCardStats } = await ok(`/profile/me?range=${range}`, { token: winner.token });
      expect(lastCardStats).toEqual({ games: 1, wins: 1, friendGames: 1, friendWins: 1, rounds: round, roundsWon: first.rounds_won });
    }
    // The game stays for the other when the winner deletes the account
    await pool.query('DELETE FROM users WHERE id = $1', [winner.id]);
    expect(await saved(roomCode)).toEqual([{ ...second, winner_user_id: null }]);
  });

  it('the bots are counted but not saved, and a new player has no games', async () => {
    const [me, stranger] = [await guest(), await guest()];
    const { roomCode } = await playGame([me], 3);
    await expect.poll(() => saved(roomCode)).toHaveLength(1);
    expect((await saved(roomCode))[0]).toMatchObject({ user_id: me.id, target: 0, players: 4, rounds: 1 });
    expect((await ok('/profile/me', { token: me.token })).lastCardStats).toMatchObject({ games: 1, friendGames: 0, rounds: 1 });
    expect((await ok('/profile/me', { token: stranger.token })).lastCardStats).toEqual({ games: 0, wins: 0, friendGames: 0, friendWins: 0, rounds: 0, roundsWon: 0 });
  });
});
