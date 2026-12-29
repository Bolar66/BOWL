import { pool } from '../../db/pool';
import type { HoldemGame } from '../../../../shared/holdem';

// Texas hold'em: saving the results. The bots are not saved.

export interface SavedPlayer {
  userId: number;
  placement: number;
  // The chips at the end of a tournament, and what was won or lost in a table game
  chips: number;
  potsWon: number;
  biggestPot: number;
}
export interface SavedGame {
  roomCode: string;
  game: HoldemGame;
  hands: number;
  // With the bots
  players: number;
}

// One statement, so that a game is never saved without its players. Somebody may have deleted the account during the game.
export async function saveGame(game: SavedGame, players: SavedPlayer[]) {
  const column = (key: keyof SavedPlayer) => players.map(p => p[key]);
  await pool.query(
    `WITH game AS (
       INSERT INTO holdem_games (room_code, game, hands, players) VALUES ($1, $2, $3, $4) RETURNING id
     )
     INSERT INTO holdem_game_players (game_id, user_id, placement, chips, pots_won, biggest_pot)
     SELECT game.id, p.* FROM game, unnest($5::int[], $6::int[], $7::int[], $8::int[], $9::int[]) AS p (user_id, placement, chips, pots_won, biggest_pot)
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id)`,
    [
      game.roomCode, game.game, game.hands, game.players,
      column('userId'), column('placement'), column('chips'), column('potsWon'), column('biggestPot'),
    ]
  );
}
