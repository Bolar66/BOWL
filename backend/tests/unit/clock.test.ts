import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClock, type RoomWithClock } from '../../src/games/clock';

type Step = 'first' | 'second';
interface Room extends RoomWithClock<Step> { running: boolean; startedAt: number }

const told: string[] = [];
const clock = createClock<Room, Step>();
clock.define({
  steps: {
    first: (room) => { told.push('first'); clock.schedule(room, 'second', 1_000); },
    second: () => { told.push('second'); },
  },
  isRunning: (room) => room.running,
  paused: () => { told.push('paused'); },
  shift: (room, pausedMs) => { room.startedAt += pausedMs; },
  resumed: () => { told.push('resumed'); },
});

const roomOf = (...connected: boolean[]): Room => ({
  running: true, startedAt: Date.now(), scheduled: null, paused: null,
  players: new Map(connected.map((on, i) => [i + 1, { userId: i + 1, sockets: new Set(on ? ['s'] : []) }])),
});
const ready = (room: Room, userId: number) => { room.paused!.ready.add(userId); clock.checkAllReady(room); };

beforeEach(() => { vi.useFakeTimers(); told.length = 0; });
afterEach(() => { vi.useRealTimers(); });

describe('the clock of a room', () => {
  it('waits for one step at a time, and a new one replaces the old one', () => {
    const room = roomOf(true);
    clock.schedule(room, 'second', 100);
    clock.schedule(room, 'first', 500);
    vi.advanceTimersByTime(499);
    expect(told).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(told).toEqual(['first']);
    expect(room.scheduled).toEqual({ step: 'second', dueAt: Date.now() + 1_000 });
    vi.advanceTimersByTime(1_000);
    expect(told).toEqual(['first', 'second']);
    expect(room.scheduled).toBeNull();
  });

  it('a pause keeps the time that was left, and nobody loses time', () => {
    const room = roomOf(true, true);
    const { startedAt } = room;
    clock.schedule(room, 'second', 1_000);
    vi.advanceTimersByTime(400);
    clock.pause(room, 'Ville');
    clock.pause(room, 'Matti');
    expect(room.paused).toMatchObject({ byName: 'Ville', remainingMs: 600 });
    vi.advanceTimersByTime(60_000);
    ready(room, 1);
    expect(told).toEqual(['paused']);
    ready(room, 2);
    expect(told).toEqual(['paused', 'resumed']);
    expect(room.startedAt).toBe(startedAt + 60_000);
    vi.advanceTimersByTime(599);
    expect(told).not.toContain('second');
    vi.advanceTimersByTime(1);
    expect(told).toContain('second');
  });

  it('a player who has left is not waited for, but an empty room is', () => {
    const room = roomOf(true, false);
    clock.schedule(room, 'second', 1_000);
    clock.pause(room, 'Ville');
    room.players.get(1)!.sockets.clear();
    clock.checkAllReady(room);
    expect(room.paused).not.toBeNull();
    room.players.get(1)!.sockets.add('new');
    ready(room, 1);
    expect(room.paused).toBeNull();
  });

  it('stopping forgets the step and the pause, and a game that is not running cannot be paused', () => {
    const room = roomOf(true);
    clock.schedule(room, 'second', 10);
    clock.pause(room, 'Ville');
    clock.stop(room);
    vi.advanceTimersByTime(1_000);
    expect(told).toEqual(['paused']);
    expect([room.scheduled, room.paused]).toEqual([null, null]);
    room.running = false;
    clock.pause(room, 'Ville');
    expect(room.paused).toBeNull();
  });
});
