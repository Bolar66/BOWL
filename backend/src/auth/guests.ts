import { pool } from '../db/pool';
import { logger } from '../utils/logger';
import { GUEST_PASSWORD_MARKER } from './passwords';
import { GUEST_TTL_S } from './tokens';

// Privacy: nothing is kept without a reason. A guest whose login has expired cannot come back, because there is no
// password, so the account is of no use to anyone. An account with a password is never deleted by itself.
const UNUSED_DAYS = GUEST_TTL_S / (24 * 60 * 60);
// The rest wait for the next hour, so that one clean-up never takes long
const BATCH = 500;

export async function purgeUnusedGuests(): Promise<void> {
  const deleted = await pool.query(
    `DELETE FROM users WHERE id IN (
       SELECT id FROM users WHERE password_hash = $1 AND last_active_at < now() - make_interval(days => $2)
       ORDER BY last_active_at LIMIT $3)`,
    [GUEST_PASSWORD_MARKER, UNUSED_DAYS, BATCH]
  );
  if (deleted.rowCount) logger.info({ count: deleted.rowCount }, 'unused guest accounts deleted');
}

// Games whose every player has been deleted. A game that is just being made may not have its players yet.
export async function purgeGamesWithoutPlayers(): Promise<void> {
  const tables = [
    ['games', 'game_players'], ['flag_games', 'flag_game_players'], ['trivia_games', 'trivia_game_players'],
    ['shuffleboard_games', 'shuffleboard_game_players'], ['knockout_games', 'knockout_game_players'],
    ['last_card_games', 'last_card_game_players'], ['fifty_two_games', 'fifty_two_game_players'],
    ['holdem_games', 'holdem_game_players'],
  ];
  for (const [games, players] of tables) {
    await pool.query(
      `DELETE FROM ${games} g WHERE created_at < now() - interval '1 day' AND NOT EXISTS (SELECT 1 FROM ${players} p WHERE p.game_id = g.id)`
    );
  }
}
