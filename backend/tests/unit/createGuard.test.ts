import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowRoomCreation, CREATE_WINDOW_MS, MAX_NEW_ROOMS } from '../../src/realtime/createGuard';
import { securityEvent } from '../../src/security/events';

vi.mock('../../src/security/events', () => ({ securityEvent: vi.fn() }));

// Every test uses its own user, because the counters are kept in memory
let userId = 1000;
const make = (count: number, id = userId) => Array.from({ length: count }, () => allowRoomCreation(id));

beforeEach(() => {
  userId += 1;
  vi.mocked(securityEvent).mockClear();
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); });

describe('createGuard', () => {
  it('lets a player make rooms up to the limit', () => {
    expect(make(MAX_NEW_ROOMS).every(Boolean)).toBe(true);
    expect(allowRoomCreation(userId)).toBe(false);
  });

  it('does not affect other players', () => {
    make(MAX_NEW_ROOMS + 1);
    expect(allowRoomCreation(userId + 500)).toBe(true);
  });

  it('ends when the time window ends, also for someone who kept trying', () => {
    make(MAX_NEW_ROOMS + 20);
    vi.advanceTimersByTime(CREATE_WINDOW_MS - 1);
    expect(allowRoomCreation(userId)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(allowRoomCreation(userId)).toBe(true);
  });

  it('is written to the security log once per time window', () => {
    make(MAX_NEW_ROOMS + 5);
    expect(securityEvent).toHaveBeenCalledTimes(1);
    expect(securityEvent).toHaveBeenCalledWith('rate_limited', { userId, details: { limit: 'room-create' } });
  });
});
