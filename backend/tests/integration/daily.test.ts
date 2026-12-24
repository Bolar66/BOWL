import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { DAILY_TASKS, type Daily, type DailyAnswer } from '../../../shared/daily';
import { dayBefore } from '../../src/games/daily/day';
import { forgetDays } from '../../src/games/daily/daily';
import { startServer, tokenFor } from './helpers';
import { countedUsage, defaultQuery, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

let url: string;
let close: () => Promise<void>;
// The two tables of the Daily Bowl
const bowls = new Map<string, unknown>();
const answers: { user: number; day: string; task: number; value: unknown; credit: number }[] = [];

beforeAll(async () => { ({ url, close } = await startServer()); });
beforeEach(() => {
  bowls.clear();
  answers.length = 0;
  forgetDays();
  poolMock.query.mockReset().mockImplementation(async (sql: string, params: unknown[] = []) => {
    const rows = (list: unknown[]) => ({ rows: list, rowCount: list.length });
    const [user, day, task, value, credit] = params as [number, string, number, string, number];
    if (/FROM daily_bowls WHERE/.test(sql)) return rows(bowls.has(params[0] as string) ? [{ tasks: bowls.get(params[0] as string) }] : []);
    if (/FROM daily_bowls/.test(sql)) return rows([...bowls].map(([d, tasks]) => ({ day: d, tasks })));
    if (/INSERT INTO daily_bowls/.test(sql)) { bowls.set(params[0] as string, JSON.parse(params[1] as string)); return rows([]); }
    if (/INSERT INTO daily_answers/.test(sql)) { answers.push({ user, day, task, value: JSON.parse(value), credit }); return rows([1]); }
    if (/SELECT value, credit FROM daily_answers/.test(sql)) return rows(answers.filter(a => a.user === user && a.day === day));
    return defaultQuery(sql, params);
  });
});
afterAll(async () => close());

const call = (userId: number | null, path = '', body?: unknown) => fetch(`${url}/api/daily${path}`, {
  method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body),
  headers: { 'Content-Type': 'application/json', ...(userId ? { Authorization: `Bearer ${tokenFor(userId, `P${userId}`)}` } : {}) },
});
const get = async (userId: number) => (await call(userId)).json() as Promise<Daily>;
const guess = (t: Daily['tasks'][number]) => (t.stick ? t.stick.min : t.kind === 'pick' ? [0] : t.kind === 'order' ? [0, 1, 2, 3] : 0);

it('the answer is told only after the player has given their own', async () => {
  const { day, tasks } = await get(1);
  for (const [i, task] of tasks.entries()) {
    const before = await (await call(1)).text();
    expect(before.match(/"solution"/g)?.length ?? 0).toBe(i);
    const reply = await (await call(1, '/answer', { day, task: i, value: guess(task) })).json() as DailyAnswer;
    expect(reply).toHaveProperty('solution');
  }
  const done = await get(1);
  expect(done.answers).toHaveLength(DAILY_TASKS);
  expect(done.friends).toEqual([]);
  expect(countedUsage()).toEqual(['daily_started_solo', 'daily_finished_solo']);
});

it('the picture of the flag does not tell the country', async () => {
  const { tasks: [flag] } = await get(1);
  expect(flag!.image).toMatch(/^\/api\/flags\/img\/[0-9a-f]{24}$/);
  const [{ code }] = [...bowls.values()][0] as [{ code: string }];
  const picture = await (await fetch(`${url}${flag!.image}`)).text();
  expect(picture).toContain('<svg');
  expect(picture).not.toContain(`flag-icons-${code}`);
});

it('an answer cannot be changed, and tasks cannot be skipped', async () => {
  const { day } = await get(1);
  const first = await (await call(1, '/answer', { day, task: 0, value: 0 })).json();
  expect(await (await call(1, '/answer', { day, task: 0, value: 1 })).json()).toEqual(first);
  expect((await call(1, '/answer', { day, task: 2, value: 0 })).status).toBe(409);
  expect(answers).toHaveLength(1);
});

it('refuses wrong input, other days, and a player who has not logged in', async () => {
  const { day } = await get(1);
  for (const body of [{}, { day, task: '0', value: 0 }, { day, task: -1, value: 0 }, { day: '24.12.2026', task: 0, value: 0 }, { day, task: 0 }, { day, task: 0, value: 7 }, { day, task: 0, value: { a: 1 } }]) {
    expect((await call(1, '/answer', body)).status, JSON.stringify(body)).toBe(400);
  }
  for (const other of [dayBefore(day), '2099-01-01']) expect((await call(1, '/answer', { day: other, task: 0, value: 0 })).status).toBe(409);
  expect((await call(null)).status).toBe(401);
  expect((await call(null, '/answer', { day, task: 0, value: 0 })).status).toBe(401);
  expect(answers).toHaveLength(0);
});
