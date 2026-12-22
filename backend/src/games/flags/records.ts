import { pool } from '../../db/pool';
import type { QuizLevel } from './quiz';
import { isQuizLevel } from '../../../../shared/flags';

// ---------- Records and statistics ----------
export async function getRecords(userId: number, level: QuizLevel, count: number) {
  const result = await pool.query(
    `WITH people AS (
       SELECT $1::int AS id
       UNION
       SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END
         FROM friendships WHERE status = 'accepted' AND (requester_id = $1 OR addressee_id = $1)
     )
     SELECT u.id, u.username, u.avatar_emoji, u.avatar_color, u.avatar_image, MAX(fp.score)::int AS best
       FROM people
       JOIN users u ON u.id = people.id
       JOIN flag_game_players fp ON fp.user_id = u.id
       JOIN flag_games g ON g.id = fp.game_id AND g.solo AND g.level = $2 AND g.question_count = $3
      GROUP BY u.id
      ORDER BY best DESC
      LIMIT 20`,
    [userId, level, count]
  );
  return result.rows.map(r => ({
    userId: r.id, username: r.username, avatarEmoji: r.avatar_emoji, avatarColor: r.avatar_color, avatarImage: r.avatar_image,
    best: r.best, isMe: r.id === userId,
  }));
}

export function parseLevel(value: unknown): QuizLevel | null {
  return isQuizLevel(value) ? value : null;
}

export interface SavedPlayer {
  userId: number;
  score: number;
  correct: number;
  half: number;
  answered: number;
  answerMs: number;
  placement: number;
}

// One statement, so that a game is never saved without its players. Somebody may have deleted the account during the game,
// which must not keep the others' results from being saved.
export async function saveGame(game: { roomCode: string; level: string; count: number; solo: boolean; winnerId: number | null }, players: SavedPlayer[]) {
  const column = (key: keyof SavedPlayer) => players.map(p => p[key]);
  await pool.query(
    `WITH game AS (
       INSERT INTO flag_games (room_code, level, question_count, solo, winner_user_id)
       VALUES ($1, $2, $3, $4, (SELECT id FROM users WHERE id = $5)) RETURNING id
     )
     INSERT INTO flag_game_players (game_id, user_id, score, correct, half, answered, answer_ms, placement)
     SELECT game.id, p.* FROM game, unnest($6::int[], $7::int[], $8::int[], $9::int[], $10::int[], $11::bigint[], $12::int[])
         AS p (user_id, score, correct, half, answered, answer_ms, placement)
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id)`,
    [
      game.roomCode, game.level, game.count, game.solo, game.winnerId,
      column('userId'), column('score'), column('correct'), column('half'), column('answered'), column('answerMs'), column('placement'),
    ]
  );
}
