import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowInvite, OTHER_ROOM_PAUSE_MS, rememberedInvites, SAME_ROOM_PAUSE_MS } from '../../src/realtime/inviteGuard';

describe('inviting a friend to a game', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('the same room is sent again after a pause, a new room sooner', () => {
    expect(allowInvite(1, 2, 'AAAA')).toBe(true);
    vi.advanceTimersByTime(OTHER_ROOM_PAUSE_MS);
    expect(allowInvite(1, 2, 'AAAA')).toBe(false);
    expect(allowInvite(1, 2, 'BBBB')).toBe(true);
    expect(allowInvite(1, 3, 'BBBB')).toBe(true);
    vi.advanceTimersByTime(SAME_ROOM_PAUSE_MS);
    expect(allowInvite(1, 2, 'BBBB')).toBe(true);
  });

  it('old invites do not stay in the memory', () => {
    vi.advanceTimersByTime(60_000); // the invites of the test above are old
    for (let to = 100; to < 1_100; to++) allowInvite(1, to, 'AAAA');
    expect(rememberedInvites()).toBeGreaterThanOrEqual(1_000);
    vi.advanceTimersByTime(SAME_ROOM_PAUSE_MS);
    allowInvite(1, 2, 'CCCC');
    expect(rememberedInvites()).toBe(1);
  });
});
