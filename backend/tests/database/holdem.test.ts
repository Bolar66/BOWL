import { describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import { TIMING } from '../../src/games/holdem/clock';
import { rooms, type roomInfo } from '../../src/games/holdem/rooms';
import { pool } from '../../src/db/pool';
import { waitFor } from '../integration/helpers';
import { enter, guest, ok, open, useRealServer, type Account } from './helpers';

useRealServer();
type Info = ReturnType<typeof roomInfo>;

// Nobody does anything, so the game checks and folds for everybody
async function playGame(accounts: Account[], bots: number) {
  Object.assign(TIMING, {
    deal: 5, dealEach: 0, bet: 1, away: 1, helped: 1, bot: 1, botMore: 1, botHard: 1, collect: 1, look: 1, runOut: 1, river: 1, show: 1, won: 1, fold: 1,
  });
  const sockets: Socket[] = await Promise.all(accounts.map(a => open(a, '/holdem')));
  const { roomCode } = await sockets[0]!.emitWithAck('he:create', {});
  for (const socket of sockets) await enter(socket, 'he', roomCode);
  for (let i = 0; i < bots; i++) sockets[0]!.emit('he:addBot');
  const over = waitFor<Info>(sockets[0]!, 'he:room', info => info.phase === 'over', 30_000);
  sockets[0]!.emit('he:start', { settings: { game: 'table', hands: 10 } });
  const info = await over;
  return { roomCode, over: info, won: rooms.get(roomCode)!.won };
}
const saved = (roomCode: string) => pool.query(
  `SELECT g.game, g.hands, g.players, p.user_id, p.placement, p.chips, p.pots_won, p.biggest_pot
     FROM holdem_games g JOIN holdem_game_players p ON p.game_id = g.id WHERE g.room_code = $1 ORDER BY p.placement, p.user_id`, [roomCode]
).then(r => r.rows);

describe("Texas hold'em in a real database", () => {
  it('a game with friends is saved, and the profile adds it up', async () => {
    const accounts = [await guest(), await guest()];
    const { roomCode, over, won } = await playGame(accounts, 0);
    await expect.poll(() => saved(roomCode)).toHaveLength(2);
    const [first, second] = await saved(roomCode);
    const { scores } = over.game!;
    expect(first).toMatchObject({ game: 'table', hands: 10, players: 2, placement: 1, chips: scores[first.user_id], pots_won: won[first.user_id]!.hands });
    expect(second).toMatchObject({ chips: scores[second.user_id], biggest_pot: won[second.user_id]!.most });

    const winner = accounts.find(a => a.id === first.user_id)!;
    for (const range of ['all', 'last5', 'last20', '30d']) {
      const { holdemStats } = await ok(`/profile/me?range=${range}`, { token: winner.token });
      expect(holdemStats).toEqual({ games: 1, wins: 1, friendGames: 1, friendWins: 1, hands: 10, potsWon: first.pots_won, biggestPot: first.biggest_pot });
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
    expect((await ok('/profile/me', { token: me.token })).holdemStats).toMatchObject({ games: 1, friendGames: 0 });
    expect((await ok('/profile/me', { token: stranger.token })).holdemStats).toEqual({ games: 0, wins: 0, friendGames: 0, friendWins: 0, hands: 0, potsWon: 0, biggestPot: 0 });
  });
});
