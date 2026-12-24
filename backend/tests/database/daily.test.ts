import { expect, it } from 'vitest';
import { DAILY_TASKS, type Daily } from '../../../shared/daily';
import { answerDaily, forgetDays, getDaily } from '../../src/games/daily/daily';
import { pool } from '../../src/db/pool';
import { guest, useRealServer } from './helpers';

useRealServer();

// Days long ago, so that the real days of the development database are left alone
const at = (day: number, clock = '12:00') => Date.parse(`2001-03-${String(day).padStart(2, '0')}T${clock}:00+02:00`);
const value = (task: Daily['tasks'][number]) => (task.stick ? task.stick.min : task.kind === 'pick' ? [0] : task.kind === 'order' ? [0, 1, 2, 3] : 0);
const play = async (userId: number, now: number, count: number = DAILY_TASKS) => {
  const { day, tasks } = await getDaily(userId, now);
  for (let i = 0; i < count; i++) expect(await answerDaily(userId, day, i, value(tasks[i]!), now)).toHaveProperty('answer');
};
const clean = () => pool.query(`DELETE FROM daily_answers WHERE day < '2002-01-01'`).then(() => pool.query(`DELETE FROM daily_bowls WHERE day < '2002-01-01'`));

it('everyone gets the same tasks, one try, and sees the friends only after the last answer', async () => {
  await clean();
  try {
    const [me, friend, stranger] = [await guest(), await guest(), await guest()];
    await pool.query(`INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'accepted')`, [me.id, friend.id]);
    const mine = await getDaily(me.id, at(5));
    forgetDays();
    const theirs = await getDaily(friend.id, at(5));
    expect(theirs.tasks.map(t => [t.text, t.options])).toEqual(mine.tasks.map(t => [t.text, t.options]));
    expect(mine).toMatchObject({ day: '2001-03-05', answers: [], streak: 0, friends: null });

    await play(friend.id, at(5));
    await play(stranger.id, at(5));
    expect((await getDaily(me.id, at(5))).friends).toBeNull();
    expect(await answerDaily(me.id, '2001-03-05', 1, 0, at(5))).toEqual({ problem: 'order' });
    const first = await answerDaily(me.id, '2001-03-05', 0, 0, at(5));
    // A second try gets the answer of the first one, also from two devices at the same moment
    expect(await Promise.all([1, 2].map(v => answerDaily(me.id, '2001-03-05', 0, v, at(5))))).toEqual([first, first]);
    await play(me.id, at(5));
    const done = await getDaily(me.id, at(5));
    expect(done.answers).toHaveLength(DAILY_TASKS);
    expect(done.friends!.map(f => f.userId).sort()).toEqual([me.id, friend.id].sort());
    expect(done.friends!.every(f => f.credits.length === DAILY_TASKS)).toBe(true);
    expect(done.streak).toBe(1);

    // The next days: the streak goes on, and a bowl that was begun before midnight can be finished after it
    await play(me.id, at(6, '23:59'), 2);
    const late = await getDaily(me.id, at(6, '23:59'));
    for (let i = 2; i < DAILY_TASKS; i++) expect(await answerDaily(me.id, '2001-03-06', i, value(late.tasks[i]!), at(7, '00:01'))).toHaveProperty('answer');
    expect((await getDaily(me.id, at(7))).streak).toBe(2);
    expect(await answerDaily(friend.id, '2001-03-06', 0, 0, at(7))).toEqual({ problem: 'over' });
    expect(await answerDaily(me.id, '2001-03-05', 0, 0, at(7))).toEqual({ problem: 'over' });

    await pool.query('DELETE FROM users WHERE id = $1', [stranger.id]);
    expect((await pool.query('SELECT 1 FROM daily_answers WHERE user_id = $1', [stranger.id])).rows).toEqual([]);
  } finally {
    await clean();
  }
});
