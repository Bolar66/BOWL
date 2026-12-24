import { pool } from '../../db/pool';
import type { TriviaGame } from '../../../../shared/trivia';
import type { Seen } from './rules';

// Trivia quiz: saving the results, solo records, and which questions the players have already had

// How familiar each question is to these players: how many of them have had it, and how many times in all. It is
// remembered for each player and not for a room, so it works in every group that a player joins.
export async function loadSeen(userIds: number[]): Promise<Map<string, Seen>> {
  const result = await pool.query(
    `SELECT question_id, COUNT(*)::int AS players, SUM(times)::int AS times
       FROM trivia_seen WHERE user_id = ANY($1::int[]) GROUP BY question_id`,
    [userIds]
  );
  return new Map(result.rows.map(r => [r.question_id, { players: r.players, times: r.times }]));
}

export async function markSeen(userIds: number[], questionId: string) {
  if (userIds.length === 0) return;
  await pool.query(
    `INSERT INTO trivia_seen (user_id, question_id) SELECT id, $2 FROM users WHERE id = ANY($1::int[])
     ON CONFLICT (user_id, question_id) DO UPDATE SET times = trivia_seen.times + 1`,
    [userIds, questionId]
  );
}

export async function getSoloBest(userId: number, game: TriviaGame, count: number): Promise<number | null> {
  const result = await pool.query(
    `SELECT MAX(p.score)::int AS best FROM trivia_game_players p JOIN trivia_games g ON g.id = p.game_id
      WHERE p.user_id = $1 AND g.solo AND g.question_count = $2 AND g.game = $3`,
    [userId, count, game]
  );
  return result.rows[0]?.best ?? null;
}

// The best solo results of the user and their friends for a length
export async function getRecords(userId: number, game: TriviaGame, count: number) {
  const result = await pool.query(
    `WITH people AS (
       SELECT $1::int AS id
       UNION
       SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END
         FROM friendships WHERE status = 'accepted' AND (requester_id = $1 OR addressee_id = $1)
     )
     SELECT u.id, u.username, u.avatar_emoji, u.avatar_color, u.avatar_image, MAX(p.score)::int AS best
       FROM people
       JOIN users u ON u.id = people.id
       JOIN trivia_game_players p ON p.user_id = u.id
       JOIN trivia_games g ON g.id = p.game_id AND g.solo AND g.question_count = $2 AND g.game = $3
      GROUP BY u.id
      ORDER BY best DESC
      LIMIT 20`,
    [userId, count, game]
  );
  return result.rows.map(r => ({
    userId: r.id, username: r.username, avatarEmoji: r.avatar_emoji, avatarColor: r.avatar_color, avatarImage: r.avatar_image,
    best: r.best, isMe: r.id === userId,
  }));
}

export interface SavedPlayer {
  userId: number;
  score: number;
  correct: number;
  closest: number;
  answered: number;
  answerMs: number;
  placement: number;
}

// One statement, so that a game is never saved without its players. Somebody may have deleted the account during the game.
export async function saveGame(game: { roomCode: string; solo: boolean; game: TriviaGame; count: number; winnerId: number | null }, players: SavedPlayer[]) {
  const column = (key: keyof SavedPlayer) => players.map(p => p[key]);
  await pool.query(
    `WITH game AS (
       INSERT INTO trivia_games (room_code, question_count, solo, winner_user_id, game)
       VALUES ($1, $2, $3, (SELECT id FROM users WHERE id = $4), $12) RETURNING id
     )
     INSERT INTO trivia_game_players (game_id, user_id, score, correct, closest, answered, answer_ms, placement)
     SELECT game.id, p.* FROM game, unnest($5::int[], $6::int[], $7::int[], $8::int[], $9::int[], $10::bigint[], $11::int[])
         AS p (user_id, score, correct, closest, answered, answer_ms, placement)
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id)`,
    [
      game.roomCode, game.count, game.solo, game.winnerId,
      column('userId'), column('score'), column('correct'), column('closest'), column('answered'), column('answerMs'), column('placement'), game.game,
    ]
  );
}
