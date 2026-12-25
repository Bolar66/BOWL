import { expect, it, vi } from 'vitest';
import { createGameRow } from '../../src/db/gameQueries';

const query = vi.hoisted(() => vi.fn(async (_sql: string, _params: unknown[]) => ({ rows: [{ id: 5 }] })));
vi.mock('../../src/db/pool', () => ({ pool: { query } }));
const codes = vi.hoisted(() => ['CUPS', 'FREE']);
vi.mock('../../src/utils/roomCode', () => ({ generateRoomCode: () => codes.shift() }));

it('a game does not get a code that is in use elsewhere', async () => {
  expect(await createGameRow('classic', 3, 1, [1], code => code === 'CUPS')).toEqual({ id: 5, roomCode: 'FREE' });
  expect(query.mock.calls.map(([, params]) => params[0])).toEqual(['FREE']);
});
