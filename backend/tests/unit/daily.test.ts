import { describe, expect, it } from 'vitest';
import { DAILY_KINDS, dateText, shareDaily } from '../../../shared/daily';
import { dayBefore, dayOf, streakOf, untilNextDay } from '../../src/games/daily/day';
import { checkDaily, drawTasks, publicTask, reveal, type Lookup, type StoredTask } from '../../src/games/daily/tasks';
import { countryByCode } from '../../src/games/flags/quiz';
import { QUESTIONS } from '../../src/games/trivia/questions';

const byId = new Map(Object.values(QUESTIONS).flat().map(q => [q.id, q]));
const look: Lookup = { question: id => byId.get(id), country: countryByCode, image: () => '/picture' };
const idOf = (t: StoredTask) => (t.kind === 'flag' ? t.code : t.id);
const draw = () => drawTasks(QUESTIONS, new Set());

describe('the tasks of a day', () => {
  it('are answered in five different ways, from different topics', () => {
    for (let i = 0; i < 200; i++) {
      const tasks = draw();
      expect(tasks.map(t => t.kind)).toEqual([...DAILY_KINDS]);
      const topics = tasks.flatMap(t => (t.kind === 'flag' ? [] : [byId.get(t.id)!.topic]));
      expect(new Set(topics).size).toBe(4);
      const [flag] = tasks;
      expect(flag!.kind === 'flag' && new Set(flag!.options).size === 4 && flag!.options.includes(flag!.code)).toBe(true);
    }
  });

  it('do not come again in 45 days, although some topics have only ten questions of a kind', () => {
    const used = new Set<string>();
    let again = 0;
    for (let day = 0; day < 45; day++) {
      for (const t of drawTasks(QUESTIONS, used)) {
        if (used.has(idOf(t))) again += 1;
        used.add(idOf(t));
      }
    }
    expect(again).toBe(0);
  });

  it('are asked without the answer', () => {
    for (let i = 0; i < 50; i++) {
      for (const task of draw()) {
        const asked = publicTask(task, look);
        expect(Object.keys(asked).sort()).toEqual(['ends', 'image', 'kind', 'options', 'stick', 'text']);
        if (task.kind !== 'flag') expect(JSON.stringify(asked)).not.toContain(task.id);
      }
    }
  });
});

describe('an answer', () => {
  const value = (task: StoredTask) => reveal(task, 0, 0, look).solution;

  it('that is right gives a full mark in every kind', () => {
    for (const task of draw()) expect(checkDaily(task, value(task), look)?.credit).toBe(2);
  });

  it('that cannot be an answer is refused', () => {
    for (const task of draw()) for (const bad of [null, 'x', {}, -1, 99.5, [9], [0, 0]]) {
      if (task.kind === 'number' && typeof bad === 'number') continue;
      expect(checkDaily(task, bad, look), `${task.kind} ${JSON.stringify(bad)}`).toBeNull();
    }
  });

  it('that is close gives a part', () => {
    const [, , number, pick, order] = draw() as [StoredTask, StoredTask, StoredTask, StoredTask, StoredTask];
    const q = byId.get(idOf(number))!;
    if (q.kind !== 'number') throw new Error('not a number');
    const width = q.stick.max - q.stick.min;
    const inside = (v: number) => (v > q.stick.max || v < q.stick.min ? 2 * q.answer - v : v);
    // The guess is moved to the nearest line of the stick, so places near the limits are left out
    expect(checkDaily(number, inside(q.answer + width * 0.3), look)?.credit).toBe(0);
    const right = value(pick) as number[];
    expect(checkDaily(pick, right.slice(1), look)?.credit).toBe(right.length > 1 ? 1 : 0);
    expect(checkDaily(pick, [0, 1, 2, 3, 4, 5], look)?.credit).toBe(0);
    const [a, b, c, d] = value(order) as [number, number, number, number];
    expect(checkDaily(order, [b, a, c, d], look)?.credit).toBe(1);
    expect(checkDaily(order, [d, c, b, a], look)?.credit).toBe(0);
  });
});

describe('the day', () => {
  it('changes at midnight in Finland, in winter and in summer', () => {
    expect(dayOf(Date.parse('2026-12-24T21:59:59Z'))).toBe('2026-12-24');
    expect(dayOf(Date.parse('2026-12-24T22:00:00Z'))).toBe('2026-12-25');
    expect(dayOf(Date.parse('2026-07-01T20:59:59Z'))).toBe('2026-07-01');
    expect(dayOf(Date.parse('2026-07-01T21:00:00Z'))).toBe('2026-07-02');
    expect(untilNextDay(Date.parse('2026-12-24T21:59:00Z'))).toBe(60_000);
    expect(dayBefore('2027-01-01')).toBe('2026-12-31');
  });

  it('keeps the streak until the end of the next day', () => {
    const days = new Set(['2026-12-20', '2026-12-22', '2026-12-23']);
    expect(streakOf(days, '2026-12-24')).toBe(2);
    expect(streakOf(new Set([...days, '2026-12-24']), '2026-12-24')).toBe(3);
    expect(streakOf(days, '2026-12-25')).toBe(0);
  });

  it('is shared without a word about the answers', () => {
    expect(dateText('2027-01-05')).toBe('5 January');
    expect(shareDaily('2026-12-24', [2, 2, 1, 0, 2], 'https://bowl.example/daily')).toBe('Daily Bowl, 24 December: 3/5\n🟩🟩🟨⬛🟩\nhttps://bowl.example/daily');
  });
});
