import { pool } from '../../db/pool';
import type { Mode } from '../../../../shared/kpsl';

// Knockout: saving the results. The bots are not saved.

export interface SavedPlayer {
  userId: number;
  // 1 = won the cup, 2 = lost the final, 3 = lost a semi-final, 5 = lost before that
  placement: number;
  won: number;
  guesses: number;
  right: number;
}
export interface SavedCup {
  roomCode: string;
  mode: Mode;
  wins: number;
  // With the bots
  players: number;
  // Null when a bot won
  championId: number | null;
}

// One statement, so that a cup is never saved without its players. Somebody may have deleted the account during the cup.
export async function saveCup(cup: SavedCup, players: SavedPlayer[]) {
  const column = (key: keyof SavedPlayer) => players.map(p => p[key]);
  await pool.query(
    `WITH game AS (
       INSERT INTO knockout_games (room_code, mode, wins_required, players, winner_user_id)
       VALUES ($1, $2, $3, $4, (SELECT id FROM users WHERE id = $5)) RETURNING id
     )
     INSERT INTO knockout_game_players (game_id, user_id, placement, matches_won, guesses, guesses_right)
     SELECT game.id, p.* FROM game, unnest($6::int[], $7::int[], $8::int[], $9::int[], $10::int[])
         AS p (user_id, placement, matches_won, guesses, guesses_right)
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id)`,
    [
      cup.roomCode, cup.mode, cup.wins, cup.players, cup.championId,
      column('userId'), column('placement'), column('won'), column('guesses'), column('right'),
    ]
  );
}
