import { pool } from '../../db/pool';
import type { BotLevel } from '../../../../shared/shuffleboard';

// Shuffleboard: saving the results

export interface SavedPlayer {
  userId: number;
  points: number;
  // The most points in one round, the weights of the other side knocked off, and the weights left hanging over the end
  best: number;
  knocked: number;
  hangers: number;
  placement: number;
}
export interface SavedGame {
  roomCode: string;
  target: number;
  solo: boolean;
  // How well Otto played in a solo game
  level: BotLevel | null;
  winnerId: number | null;
  rounds: number;
}

// One statement, so that a game is never saved without its players. Somebody may have deleted the account during the game.
export async function saveGame(game: SavedGame, players: SavedPlayer[]) {
  const column = (key: keyof SavedPlayer) => players.map(p => p[key]);
  await pool.query(
    `WITH game AS (
       INSERT INTO shuffleboard_games (room_code, target, solo, bot_level, winner_user_id, rounds)
       VALUES ($1, $2, $3, $4, (SELECT id FROM users WHERE id = $5), $6) RETURNING id
     )
     INSERT INTO shuffleboard_game_players (game_id, user_id, points, best_round, knocked_off, hangers, placement)
     SELECT game.id, p.* FROM game, unnest($7::int[], $8::int[], $9::int[], $10::int[], $11::int[], $12::int[])
         AS p (user_id, points, best_round, knocked_off, hangers, placement)
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id)`,
    [
      game.roomCode, game.target, game.solo, game.level, game.winnerId, game.rounds,
      column('userId'), column('points'), column('best'), column('knocked'), column('hangers'), column('placement'),
    ]
  );
}
