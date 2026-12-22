import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInbox, createServerClock } from '../../src/hooks/serverClock';

describe('server clock', () => {
  it('does not know the time before the server has told it', () => {
    const clock = createServerClock();
    expect(clock.toPage(1000)).toBeNull();
    clock.add(100, 5000, 200);
    expect(clock.toPage(5000)).toBe(150);
    clock.forget();
    expect(clock.toPage(5000)).toBeNull();
  });

  it('trusts the answer that came the fastest', () => {
    const clock = createServerClock();
    // The way back took a second, so this one is wrong by half a second
    clock.add(0, 10_000, 1000);
    clock.add(2000, 12_010, 2020);
    clock.add(3000, 13_000, 3400);
    expect(clock.toPage(12_010)).toBe(2010);
  });

  it('forgets old answers, because the clocks drift apart', () => {
    const clock = createServerClock();
    clock.add(0, 1000, 10);
    for (let i = 1; i <= 8; i++) clock.add(i * 5000, i * 5000 + 2000, i * 5000 + 100);
    expect(clock.toPage(2000)).toBe(50);
  });
});

describe('inbox', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('gives every message out at its time and in the order they came', () => {
    const inbox = createInbox();
    const got: string[] = [];
    const now = performance.now();
    inbox.put(() => got.push('step'), now + 250);
    inbox.put(() => got.push('news'), 0);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(260);
    expect(got).toEqual(['step', 'news']);
    inbox.put(() => got.push('late'), now);
    expect(got).toEqual(['step', 'news', 'late']);
  });

  it('throws away what is waiting', () => {
    const inbox = createInbox();
    const run = vi.fn();
    inbox.put(run, performance.now() + 100);
    inbox.clear();
    vi.advanceTimersByTime(1000);
    expect(run).not.toHaveBeenCalled();
  });
});
