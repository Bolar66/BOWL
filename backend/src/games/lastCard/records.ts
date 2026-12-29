import { pool } from '../../db/pool';

// Last Card: saving the results. The bots are not saved.

export interface SavedPlayer {
  userId: number;
  // The same points give the same place
  placement: number;
  // In a game of one round: the points left in the hand
  points: number;
  roundsWon: number;
}
export interface SavedGame {
  roomCode: string;
  target: number;
  stacking: boolean;
  rounds: number;
  // With the bots
  players: number;
  // Null when a bot won
  winnerId: number | null;
}

// One statement, so that a game is never saved without its players. Somebody may have deleted the account during the game.
export async function saveGame(game: SavedGame, players: SavedPlayer[]) {
  const column = (key: keyof SavedPlayer) => players.map(p => p[key]);
  await pool.query(
    `WITH game AS (
       INSERT INTO last_card_games (room_code, target, stacking, rounds, players, winner_user_id)
       VALUES ($1, $2, $3, $4, $5, (SELECT id FROM users WHERE id = $6)) RETURNING id
     )
     INSERT INTO last_card_game_players (game_id, user_id, placement, points, rounds_won)
     SELECT game.id, p.* FROM game, unnest($7::int[], $8::int[], $9::int[], $10::int[]) AS p (user_id, placement, points, rounds_won)
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id)`,
    [
      game.roomCode, game.target, game.stacking, game.rounds, game.players, game.winnerId,
      column('userId'), column('placement'), column('points'), column('roundsWon'),
    ]
  );
}
