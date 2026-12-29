import { pool } from '../../db/pool';

// 52: saving the results. The bots are not saved.

export interface SavedPlayer {
  userId: number;
  // The same points give the same place, so a victory can be shared
  placement: number;
  points: number;
  // The rounds in which the player had the best hand, and the last tricks
  handsWon: number;
  tricksWon: number;
}
export interface SavedGame {
  roomCode: string;
  deals: number;
  // With the bots
  players: number;
  // The game ended at once with a straight flush
  straightFlush: boolean;
}

// One statement, so that a game is never saved without its players. Somebody may have deleted the account during the game.
export async function saveGame(game: SavedGame, players: SavedPlayer[]) {
  const column = (key: keyof SavedPlayer) => players.map(p => p[key]);
  await pool.query(
    `WITH game AS (
       INSERT INTO fifty_two_games (room_code, deals, players, straight_flush) VALUES ($1, $2, $3, $4) RETURNING id
     )
     INSERT INTO fifty_two_game_players (game_id, user_id, placement, points, hands_won, tricks_won)
     SELECT game.id, p.* FROM game, unnest($5::int[], $6::int[], $7::int[], $8::int[], $9::int[]) AS p (user_id, placement, points, hands_won, tricks_won)
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id)`,
    [
      game.roomCode, game.deals, game.players, game.straightFlush,
      column('userId'), column('placement'), column('points'), column('handsWon'), column('tricksWon'),
    ]
  );
}
