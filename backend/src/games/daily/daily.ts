import type { Credit, Daily, DailyAnswer, DailyFriend } from '../../../../shared/daily';
import { DAILY_TASKS } from '../../../../shared/daily';
import type { AnswerValue } from '../../../../shared/trivia';
import { pool } from '../../db/pool';
import { countUsage } from '../../usage/counters';
import { imageToken } from '../flags/rooms';
import { countryByCode } from '../flags/quiz';
import { QUESTIONS } from '../trivia/questions';
import { dayBefore, dayOf, streakOf, untilNextDay } from './day';
import { checkDaily, drawTasks, publicTask, reveal, type Lookup, type StoredTask } from './tasks';

// The Daily Bowl: the tasks of the day, and the answers of the players in the database

const byId = new Map(Object.values(QUESTIONS).flat().map(q => [q.id, q]));
const look: Lookup = { question: id => byId.get(id), country: countryByCode, image: code => `/api/flags/img/${imageToken(code)}` };

// A question that has been taken away from the show after the day was drawn cannot be asked
const isWhole = (tasks: StoredTask[]) => tasks.length === DAILY_TASKS && tasks.every(t => t.kind === 'flag' || byId.has(t.id));

// The tasks of the latest days, so that they are not asked from the database for every answer
const known = new Map<string, StoredTask[]>();
export const forgetDays = () => known.clear();

async function tasksOf(day: string): Promise<StoredTask[]> {
  const ready = known.get(day);
  if (ready) return ready;
  const { rows } = await pool.query<{ day: string; tasks: StoredTask[] }>(`SELECT to_char(day, 'YYYY-MM-DD') AS day, tasks FROM daily_bowls ORDER BY daily_bowls.day DESC`);
  let tasks = rows.find(r => r.day === day)?.tasks;
  if (!tasks || !isWhole(tasks)) {
    const used = new Set(rows.flatMap(r => r.tasks.map(t => (t.kind === 'flag' ? t.code : t.id))));
    const drawn = drawTasks(QUESTIONS, used);
    // Two servers may draw at the same moment (an old and a new one during a deploy): the first one counts
    await pool.query('INSERT INTO daily_bowls (day, tasks) VALUES ($1, $2) ON CONFLICT (day) DO NOTHING', [day, JSON.stringify(drawn)]);
    const saved = await pool.query<{ tasks: StoredTask[] }>('SELECT tasks FROM daily_bowls WHERE day = $1', [day]);
    tasks = saved.rows[0]?.tasks;
    if (!tasks || !isWhole(tasks)) throw new Error(`The Daily Bowl of ${day} has a question that does not exist`);
  }
  known.clear();
  known.set(day, tasks);
  return tasks;
}

interface Given { value: AnswerValue; credit: Credit }
async function answersOf(userId: number, day: string): Promise<Given[]> {
  const { rows } = await pool.query<Given>('SELECT value, credit FROM daily_answers WHERE user_id = $1 AND day = $2 ORDER BY task', [userId, day]);
  return rows;
}

async function streak(userId: number, today: string): Promise<number> {
  const { rows } = await pool.query<{ day: string }>(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day FROM daily_answers WHERE user_id = $1 GROUP BY daily_answers.day HAVING COUNT(*) = $2`, [userId, DAILY_TASKS]
  );
  return streakOf(new Set(rows.map(r => r.day)), today);
}

// The best first, and the player's friends only
async function friendsOf(userId: number, day: string): Promise<DailyFriend[]> {
  const { rows } = await pool.query(
    `WITH people AS (
       SELECT $1::int AS id
       UNION
       SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END
         FROM friendships WHERE status = 'accepted' AND (requester_id = $1 OR addressee_id = $1)
     )
     SELECT u.id, u.username, u.avatar_emoji, u.avatar_color, u.avatar_image, array_agg(a.credit::int ORDER BY a.task) AS credits
       FROM people JOIN users u ON u.id = people.id JOIN daily_answers a ON a.user_id = u.id AND a.day = $2
      GROUP BY u.id HAVING COUNT(*) = $3
      ORDER BY COUNT(*) FILTER (WHERE a.credit = 2) DESC, SUM(a.credit) DESC, u.username
      LIMIT 20`,
    [userId, day, DAILY_TASKS]
  );
  return rows.map(r => ({
    userId: r.id, username: r.username, avatarEmoji: r.avatar_emoji, avatarColor: r.avatar_color, avatarImage: r.avatar_image, credits: r.credits, isMe: r.id === userId,
  }));
}

export async function getDaily(userId: number, now = Date.now()): Promise<Daily> {
  const day = dayOf(now);
  const tasks = await tasksOf(day);
  const given = await answersOf(userId, day);
  const done = given.length === DAILY_TASKS;
  const [days, friends] = await Promise.all([streak(userId, day), done ? friendsOf(userId, day) : null]);
  return {
    day, tasks: tasks.map(t => publicTask(t, look)), answers: given.map((g, i) => reveal(tasks[i]!, g.value, g.credit, look)), streak: days, nextInMs: untilNextDay(now), friends,
  };
}

export type AnswerOutcome = { answer: DailyAnswer } | { problem: 'over' | 'order' | 'invalid' };

// One try for each task, in order. An answer that comes again gets the first one back: the reply may have been lost on the way.
export async function answerDaily(userId: number, day: string, index: number, value: unknown, now = Date.now()): Promise<AnswerOutcome> {
  const today = dayOf(now);
  if (day !== today && day !== dayBefore(today)) return { problem: 'over' };
  const before = await answersOf(userId, day);
  // A bowl that was begun before midnight can be finished after it
  if (day !== today && before.length === 0) return { problem: 'over' };
  const tasks = await tasksOf(day);
  const task = tasks[index];
  if (!task || index > before.length) return { problem: 'order' };
  const earlier = before[index];
  if (earlier) return { answer: reveal(task, earlier.value, earlier.credit, look) };
  const checked = checkDaily(task, value, look);
  if (!checked) return { problem: 'invalid' };
  const saved = await pool.query(
    `INSERT INTO daily_answers (user_id, day, task, value, credit) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (user_id, day, task) DO NOTHING`,
    [userId, day, index, JSON.stringify(checked.value), checked.credit]
  );
  if (!saved.rowCount) {
    // The same player answered on two devices at the same moment
    const first = (await answersOf(userId, day))[index];
    if (first) return { answer: reveal(task, first.value, first.credit, look) };
  }
  if (index === 0) countUsage('daily_started_solo');
  if (index === DAILY_TASKS - 1) countUsage('daily_finished_solo');
  return { answer: reveal(task, checked.value, checked.credit, look) };
}
