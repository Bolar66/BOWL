import { pool } from '../../db/pool';
import type { QuizLevel } from './quiz';
import { LEVELS } from './rooms';

// ---------- Ennätykset ja tilastot ----------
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
  return LEVELS.includes(value as QuizLevel) ? value as QuizLevel : null;
}
