import { pool } from './pool';
import { generateRoomCode } from '../utils/roomCode';

// Each of these saves everything in one statement, so a fault in the middle never leaves half a game. The players are joined
// to the users table: bots have a negative id and no row there, and somebody may have deleted the account during the game,
// which must not keep the others' results from being saved.

export async function getGameIdByRoomCode(roomCode: string): Promise<number | null> {
  const result = await pool.query(
    'SELECT id FROM games WHERE room_code = $1 ORDER BY id DESC LIMIT 1',
    [roomCode]
  );
  return result.rows[0]?.id ?? null;
}

export async function getLatestGameByRoomCode(
  roomCode: string
): Promise<{ id: number; status: string; hostUserId: number | null } | null> {
  const result = await pool.query(
    'SELECT id, status, host_user_id FROM games WHERE room_code = $1 ORDER BY id DESC LIMIT 1',
    [roomCode]
  );
  const row = result.rows[0];
  return row ? { id: row.id, status: row.status, hostUserId: row.host_user_id } : null;
}

// Marks the game as started and gives a game_players row to exactly the people who are in it: some joined the room after the
// previous game, and some have left before this one. The game row is created with the default settings when the room is opened,
// so the settings at the start (mode and wins needed) are updated here for the history and statistics.
export async function markGameStarted(
  gameId: number,
  playerUserIds: number[],
  mode: string,
  winsRequired: number
): Promise<void> {
  await pool.query(
    `WITH game AS (UPDATE games SET status = 'playing', mode = $2, wins_required = $3 WHERE id = $1 RETURNING id),
     gone AS (DELETE FROM game_players WHERE game_id = $1 AND user_id <> ALL($4::int[]))
     INSERT INTO game_players (game_id, user_id)
     SELECT game.id, u.id FROM game, users u WHERE u.id = ANY($4::int[])
     ON CONFLICT (game_id, user_id) DO NOTHING`,
    [gameId, mode, winsRequired, playerUserIds]
  );
}

export async function saveRound(
  gameId: number,
  roundNumber: number,
  picks: { userId: number; symbol: string | null; isBot: boolean; outcome: 'win' | 'loss' | 'draw' }[]
): Promise<void> {
  const picked = picks.filter(p => p.symbol !== null);
  await pool.query(
    `WITH round AS (INSERT INTO rounds (game_id, round_number, resolved_at) VALUES ($1, $2, now()) RETURNING id)
     INSERT INTO round_picks (round_id, user_id, symbol, is_bot_pick, outcome)
     SELECT round.id, p.user_id, p.symbol, p.is_bot, p.outcome
       FROM round, unnest($3::int[], $4::text[], $5::boolean[], $6::text[]) AS p (user_id, symbol, is_bot, outcome)
       JOIN users u ON u.id = p.user_id`,
    [gameId, roundNumber, picked.map(p => p.userId), picked.map(p => p.symbol), picked.map(p => p.isBot), picked.map(p => p.outcome)]
  );
}

interface SymbolStat {
  count: number;
  wins: number;
  losses: number;
  draws: number;
}

export async function finalizeGame(
  gameId: number,
  mode: string,
  playerWins: { userId: number; wins: number }[],
  symbolStats: Record<number, Record<string, SymbolStat>>,
  winnerUserId: number | null
): Promise<void> {
  const stats = Object.entries(symbolStats).flatMap(([userId, bySymbol]) =>
    Object.entries(bySymbol).map(([symbol, s]) => ({ userId: Number(userId), symbol, ...s })));
  const column = (key: keyof (typeof stats)[number]) => stats.map(s => s[key]);
  await pool.query(
    // A game counts as a bot game if it had only one real player (the rest were bots). Somebody may have come back to a game
    // that began without them, and has no row before this.
    `WITH game AS (
       UPDATE games SET status = 'finished', winner_user_id = (SELECT id FROM users WHERE id = $2) WHERE id = $1
     ), players AS (
       INSERT INTO game_players (game_id, user_id, wins)
       SELECT $1, u.id, p.wins FROM unnest($3::int[], $4::int[]) AS p (user_id, wins) JOIN users u ON u.id = p.user_id
       ON CONFLICT (game_id, user_id) DO UPDATE SET wins = EXCLUDED.wins RETURNING user_id
     ), everyone AS (
       SELECT user_id FROM game_players WHERE game_id = $1 UNION SELECT user_id FROM players
     )
     INSERT INTO stats (user_id, mode, symbol, count, wins, losses, draws, vs_bots)
     SELECT s.user_id, $5, s.symbol, s.count, s.wins, s.losses, s.draws, (SELECT COUNT(*) < 2 FROM everyone)
       FROM unnest($6::int[], $7::text[], $8::int[], $9::int[], $10::int[], $11::int[]) AS s (user_id, symbol, count, wins, losses, draws)
       JOIN users u ON u.id = s.user_id
     ON CONFLICT (user_id, mode, symbol, vs_bots) DO UPDATE SET
       count = stats.count + EXCLUDED.count,
       wins = stats.wins + EXCLUDED.wins,
       losses = stats.losses + EXCLUDED.losses,
       draws = stats.draws + EXCLUDED.draws`,
    [
      gameId, winnerUserId, playerWins.map(p => p.userId), playerWins.map(p => p.wins), mode,
      column('userId'), column('symbol'), column('count'), column('wins'), column('losses'), column('draws'),
    ]
  );
}

// Creates a game with a room code that no other game has had and that is not in use elsewhere. For a rematch only the id is used:
// the room code that the players see stays the same.
export async function createGameRow(
  mode: string,
  winsRequired: number,
  hostUserId: number,
  playerUserIds: number[],
  inUse: (roomCode: string) => boolean = () => false
): Promise<{ id: number; roomCode: string }> {
  for (let i = 0; i < 20; i++) {
    const roomCode = generateRoomCode();
    if (inUse(roomCode)) continue;
    const { rows } = await pool.query<{ id: number }>(
      `WITH game AS (
         INSERT INTO games (room_code, mode, wins_required, host_user_id, status) VALUES ($1, $2, $3, $4, 'lobby')
         ON CONFLICT (room_code) DO NOTHING RETURNING id
       ), players AS (
         INSERT INTO game_players (game_id, user_id) SELECT game.id, u.id FROM game, users u WHERE u.id = ANY($5::int[])
       )
       SELECT id FROM game`,
      [roomCode, mode, winsRequired, hostUserId, playerUserIds]
    );
    if (rows[0]) return { id: rows[0].id, roomCode };
  }
  throw new Error('no free room code was found');
}
