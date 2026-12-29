import { describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import { TIMING } from '../../src/games/fiftyTwo/clock';
import { rooms, type roomInfo } from '../../src/games/fiftyTwo/rooms';
import { pool } from '../../src/db/pool';
import { waitFor } from '../integration/helpers';
import { enter, guest, ok, open, useRealServer, type Account } from './helpers';

useRealServer();
type Info = ReturnType<typeof roomInfo>;

// Nobody does anything, so the game plays the cards of everybody
async function playGame(accounts: Account[], bots: number) {
  Object.assign(TIMING, {
    deal: 10, dealEach: 0, swap: 1, chosen: 1, look: 1, tell: 1, play: 1, away: 1, bot: 1, botMore: 1, pass: 1, passMore: 1, say: 1, trick: 1, taken: 1, score: 1, best: 1,
  });
  const sockets: Socket[] = await Promise.all(accounts.map(a => open(a, '/fifty-two')));
  const { roomCode } = await sockets[0]!.emitWithAck('ft:create', {});
  for (const socket of sockets) await enter(socket, 'ft', roomCode);
  for (let i = 0; i < bots; i++) sockets[0]!.emit('ft:addBot');
  const over = waitFor<Info>(sockets[0]!, 'ft:room', info => info.phase === 'over', 30_000);
  sockets[0]!.emit('ft:start', {});
  const info = await over;
  return { roomCode, over: info, won: rooms.get(roomCode)!.won };
}
const saved = (roomCode: string) => pool.query(
  `SELECT g.deals, g.players, g.straight_flush, p.user_id, p.placement, p.points, p.hands_won, p.tricks_won
     FROM fifty_two_games g JOIN fifty_two_game_players p ON p.game_id = g.id WHERE g.room_code = $1 ORDER BY p.placement, p.user_id`, [roomCode]
).then(r => r.rows);

describe('52 in a real database', () => {
  it('a game with friends is saved, and the profile adds it up', async () => {
    const accounts = [await guest(), await guest()];
    const { roomCode, over, won } = await playGame(accounts, 0);
    await expect.poll(() => saved(roomCode)).toHaveLength(2);
    const [first, second] = await saved(roomCode);
    const { scores, deal } = over.game!;
    expect(first).toMatchObject({ deals: deal, players: 2, placement: 1, points: scores[first.user_id], tricks_won: won[first.user_id]!.tricks });
    expect(second).toMatchObject({ points: scores[second.user_id], hands_won: won[second.user_id]!.hands + won[second.user_id]!.best });

    const winner = accounts.find(a => a.id === first.user_id)!;
    for (const range of ['all', 'last5', 'last20', '30d']) {
      const { fiftyTwoStats } = await ok(`/profile/me?range=${range}`, { token: winner.token });
      expect(fiftyTwoStats).toEqual({ games: 1, wins: 1, friendGames: 1, friendWins: 1, deals: deal, points: first.points, handsWon: first.hands_won, tricksWon: first.tricks_won });
    }
    // The game stays for the other when the winner deletes the account
    await pool.query('DELETE FROM users WHERE id = $1', [winner.id]);
    expect(await saved(roomCode)).toEqual([second]);
  });

  it('the bots are counted but not saved, and a new player has no games', async () => {
    const [me, stranger] = [await guest(), await guest()];
    const { roomCode } = await playGame([me], 3);
    await expect.poll(() => saved(roomCode)).toHaveLength(1);
    expect((await saved(roomCode))[0]).toMatchObject({ user_id: me.id, players: 4 });
    expect((await ok('/profile/me', { token: me.token })).fiftyTwoStats).toMatchObject({ games: 1, friendGames: 0 });
    expect((await ok('/profile/me', { token: stranger.token })).fiftyTwoStats).toEqual({ games: 0, wins: 0, friendGames: 0, friendWins: 0, deals: 0, points: 0, handsWon: 0, tricksWon: 0 });
  });
});
