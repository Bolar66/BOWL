import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../src/db/pool', () => ({ pool: { query, on: vi.fn() } }));
vi.mock('../../src/utils/logger', async importOriginal => ({ ...(await importOriginal<object>()), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { CLEANUP_EVERY_MS, FIRST_CLEANUP_MS, startCleanUps } from '../../src/db/cleanup';
import { logger } from '../../src/utils/logger';

const cleaned = () => query.mock.calls.map(([sql]) => /DELETE FROM (\w+)/.exec(sql as string)?.[1]);
const TABLES = ['sessions', 'users', 'games', 'flag_games', 'trivia_games', 'shuffleboard_games', 'knockout_games', 'last_card_games', 'fifty_two_games', 'holdem_games', 'email_verifications', 'password_resets', 'security_events', 'saved_rooms', 'client_faults', 'friend_requests'];

beforeEach(() => { vi.useFakeTimers(); query.mockReset().mockResolvedValue({ rows: [], rowCount: 0 }); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

it('a server that goes to sleep after 15 minutes has cleaned up everything', async () => {
  startCleanUps();
  await vi.advanceTimersByTimeAsync(FIRST_CLEANUP_MS - 1);
  expect(cleaned()).toEqual([]);
  await vi.advanceTimersByTimeAsync(9 * 60 * 1000);
  expect(cleaned()).toEqual(TABLES);
});

it('and one that stays awake does it every hour, although one of them fails', async () => {
  query.mockImplementation(async (sql: string) => { if (/FROM users/.test(sql)) throw new Error('no connection'); return { rows: [], rowCount: 0 }; });
  startCleanUps();
  await vi.advanceTimersByTimeAsync(CLEANUP_EVERY_MS);
  expect(cleaned()).toEqual([...TABLES, ...TABLES]);
  expect(vi.mocked(logger.error)).toHaveBeenCalledWith(expect.objectContaining({ task: 'unused guest accounts' }), 'clean-up failed');
});
