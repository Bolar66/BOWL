import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowJoinAttempt, clearJoinAttempt, JOIN_WINDOW_MS, MAX_WRONG_CODES } from '../../src/realtime/joinGuard';
import { securityEvent } from '../../src/security/events';

vi.mock('../../src/security/events', () => ({ securityEvent: vi.fn() }));

// Every test uses its own user, because the counters are kept in memory
let userId = 1000;
const code = (i: number) => `A${String(i).padStart(3, '0')}`;
const guess = (count: number, from = 0) => Array.from({ length: count }, (_, i) => allowJoinAttempt(userId, 'flags', code(from + i)));

beforeEach(() => {
  userId += 1;
  vi.mocked(securityEvent).mockClear();
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); });

describe('joinGuard', () => {
  it('blocks a user after too many different wrong codes, in both games', () => {
    expect(guess(MAX_WRONG_CODES).every(Boolean)).toBe(true);
    expect(allowJoinAttempt(userId, 'flags', 'ZZZZ')).toBe(false);
    expect(allowJoinAttempt(userId, 'kpsl', 'ZZZZ')).toBe(false);
  });

  it('counts the same code in the two games as two guesses', () => {
    for (let i = 0; i < MAX_WRONG_CODES; i++) expect(allowJoinAttempt(userId, i % 2 ? 'flags' : 'kpsl', code(i >> 1))).toBe(true);
    expect(allowJoinAttempt(userId, 'flags', 'ZZZZ')).toBe(false);
  });

  it('does not affect other users', () => {
    guess(MAX_WRONG_CODES + 1);
    expect(allowJoinAttempt(userId + 500, 'flags', 'ZZZZ')).toBe(true);
  });

  it('trying the same code again (reload, reconnect) is not guessing', () => {
    for (let i = 0; i < 200; i++) expect(allowJoinAttempt(userId, 'flags', 'ABCD')).toBe(true);
    expect(guess(MAX_WRONG_CODES - 1).every(Boolean)).toBe(true);
  });

  it('a join that succeeded is not counted', () => {
    for (let i = 0; i < 100; i++) {
      expect(allowJoinAttempt(userId, 'kpsl', code(i))).toBe(true);
      clearJoinAttempt(userId, 'kpsl', code(i));
    }
  });

  it('the block ends when the time window ends', () => {
    guess(MAX_WRONG_CODES + 1);
    vi.advanceTimersByTime(JOIN_WINDOW_MS - 1);
    expect(allowJoinAttempt(userId, 'flags', 'ZZZZ')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(guess(MAX_WRONG_CODES).every(Boolean)).toBe(true);
  });

  it('a block is written to the security log once per time window', () => {
    guess(MAX_WRONG_CODES + 5);
    expect(securityEvent).toHaveBeenCalledTimes(1);
    expect(securityEvent).toHaveBeenCalledWith('rate_limited', { userId, details: { limit: 'room-code' } });
  });
});
