import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { PRACTICE_ROUNDS, sealOf, unpackMoves, type PlayingStyle, type PracticeReply } from '../../../shared/mind';
import { forgetPractice } from '../../src/games/kpsl/practice';
import { startServer, tokenFor } from './helpers';
import { countedUsage, defaultQuery, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
beforeEach(() => { poolMock.query.mockReset().mockImplementation(defaultQuery); forgetPractice(); });
afterAll(async () => close());

const post = (path: string, body: unknown, userId: number | null = 1) => fetch(`${url}/api/practice${path}`, {
  method: 'POST', body: JSON.stringify(body),
  headers: { 'Content-Type': 'application/json', ...(userId ? { Authorization: `Bearer ${tokenFor(userId, `P${userId}`)}` } : {}) },
});
const start = async (userId = 1) => (await post('', {}, userId)).json() as Promise<{ game: string; seal: string; best: unknown }>;
const saved = () => poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO practice_games/.test(String(sql))).map(([, params]) => params as unknown[]);

it('a practice game goes through all of its rounds and is saved once', async () => {
  const { game, seal } = await start();
  let sealed: string | null = seal;
  let last: PracticeReply | null = null;
  for (let round = 1; round <= PRACTICE_ROUNDS; round++) {
    const res = await post('/hand', { game, round, hand: 'paper' });
    expect(res.status).toBe(200);
    last = await res.json() as PracticeReply;
    expect(last.round).toBe(round);
    expect(await sealOf(last.hand, last.salt)).toBe(sealed);
    sealed = last.seal;
  }
  expect(last!.end!.habits[0]).toMatchObject({ what: 'favourite', hand: 'paper' });
  // The last answer can be asked again, but the game does not go on or get saved again
  expect(await (await post('/hand', { game, round: PRACTICE_ROUNDS, hand: 'paper' })).json()).toEqual(last);
  expect((await post('/hand', { game, round: PRACTICE_ROUNDS + 1, hand: 'paper' })).status).toBe(409);
  expect(saved()).toHaveLength(1);
  const [[userId, won, lost, moves]] = saved() as [[number, number, number, string]];
  expect([userId, won, lost]).toEqual([1, last!.end!.won, last!.end!.lost]);
  expect(unpackMoves(moves)).toHaveLength(PRACTICE_ROUNDS);
  expect(countedUsage()).toEqual(['kpsl_started_practice', 'kpsl_finished_practice']);
});

it('the hand of the bowl is told only after the hand of the player', async () => {
  const begun = await start();
  expect(Object.keys(begun).sort()).toEqual(['best', 'game', 'seal']);
  expect(begun.seal).toMatch(/^[0-9a-f]{64}$/);
  const reply = await (await post('/hand', { game: begun.game, round: 1, hand: 'rock' })).json() as PracticeReply;
  expect(Object.keys(reply).sort()).toEqual(['end', 'guess', 'hand', 'mine', 'outcome', 'round', 'salt', 'seal']);
});

it('a hand cannot be changed after the answer, and rounds cannot be skipped', async () => {
  const { game } = await start();
  const first = await (await post('/hand', { game, round: 1, hand: 'rock' })).json() as PracticeReply;
  expect(first.mine).toBe('rock');
  expect(await (await post('/hand', { game, round: 1, hand: 'paper' })).json()).toEqual(first);
  expect((await post('/hand', { game, round: 3, hand: 'rock' })).status).toBe(409);
  expect((await post('/hand', { game, round: 2, hand: 'rock' })).status).toBe(200);
});

it('refuses wrong input, the game of somebody else, and a player who has not logged in', async () => {
  const { game } = await start();
  for (const body of [{}, { game, round: '1', hand: 'rock' }, { game, round: 1, hand: 'spock' }, { game: 1, round: 1, hand: 'rock' }]) {
    expect((await post('/hand', body)).status).toBe(400);
  }
  await start(2);
  expect((await post('/hand', { game, round: 1, hand: 'rock' }, 2)).status).toBe(409);
  expect((await post('', {}, null)).status).toBe(401);
  // A new game takes the place of the old one
  await start();
  expect((await post('/hand', { game, round: 1, hand: 'rock' })).status).toBe(409);
});

it('tells how the player plays from the latest hands', async () => {
  poolMock.query.mockImplementation(async (sql: string, params?: unknown[]) => {
    if (/SELECT moves FROM practice_games/.test(sql)) return { rows: [{ moves: 'Rr1'.repeat(10) }], rowCount: 1 };
    if (/FROM round_picks/.test(sql)) return { rows: [{ game_id: 4, symbol: 'paper', outcome: 'win' }, { game_id: 4, symbol: 'rock', outcome: 'loss' }], rowCount: 2 };
    return defaultQuery(sql, params);
  });
  const res = await fetch(`${url}/api/practice/style`, { headers: { Authorization: `Bearer ${tokenFor(1, 'P1')}` } });
  const style = await res.json() as PlayingStyle;
  expect(style.rounds).toBe(32);
  expect(style.habits[0]).toMatchObject({ what: 'favourite', hand: 'rock' });
});
