import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETURN, createClock, type RoomWithClock } from '../../src/games/clock';
import { GO_ON } from '../../src/games/goOn';
import { pack, unpack } from '../../src/games/savedRooms';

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
  regrouped: () => { told.push('regrouped'); },
});

const roomOf = (...connected: boolean[]): Room => ({
  running: true, startedAt: Date.now(), scheduled: null, paused: null,
  players: new Map(connected.map((on, i) => [i + 1, { userId: i + 1, sockets: new Set(on ? ['s'] : []) }])),
});
const ready = (room: Room, userId: number) => { room.paused!.ready.add(userId); clock.checkAllReady(room); };

beforeEach(() => { vi.useFakeTimers(); told.length = 0; });
afterEach(() => { vi.useRealTimers(); });

// The next server gets the room from the database
function restart(room: Room, downMs: number): Room {
  const saved = pack(clock.freeze(room));
  vi.advanceTimersByTime(downMs);
  const back = unpack<Room>(saved);
  clock.wait(back);
  return back;
}
const comeBack = (room: Room, userId: number) => { room.players.get(userId)!.sockets.add('new'); clock.arrived(room, userId); };

describe('a restart of the server', () => {
  it('the game goes on from the same place when everyone is back', () => {
    const room = roomOf(true, true, false);
    const { startedAt } = room;
    clock.schedule(room, 'second', 1_000);
    vi.advanceTimersByTime(400);
    const back = restart(room, 5_000);
    // The old server does nothing more with the room
    expect(told).toEqual(['paused']);
    expect(back.expected).toEqual(new Set([1, 2]));
    comeBack(back, 1);
    // A player who is in a hurry cannot leave the other one behind
    ready(back, 1);
    vi.advanceTimersByTime(3_000);
    expect(back.paused).toMatchObject({ byRestart: true, remainingMs: 600 });
    comeBack(back, 2);
    vi.advanceTimersByTime(RETURN.settleMs);
    expect(told).toEqual(['paused', 'regrouped', 'resumed']);
    expect(back.startedAt).toBe(startedAt + 5_000 + 3_000 + RETURN.settleMs);
    vi.advanceTimersByTime(600);
    expect(told).toEqual(['paused', 'regrouped', 'resumed', 'second']);
  });

  it('a player who does not come back is not waited for longer than the limit', () => {
    const room = roomOf(true, true);
    clock.schedule(room, 'second', 1_000);
    const back = restart(room, 2_000);
    comeBack(back, 1);
    vi.advanceTimersByTime(RETURN.waitMs - 1);
    expect(back.paused).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(told).toEqual(['paused', 'regrouped', 'resumed']);
  });

  it('a pause of a player stays a pause, and a room where no game is running only waits for the players', () => {
    const room = roomOf(true, true);
    clock.schedule(room, 'second', 1_000);
    clock.pause(room, 'Ville');
    room.paused!.ready.add(1);
    const back = restart(room, 2_000);
    comeBack(back, 1);
    comeBack(back, 2);
    vi.advanceTimersByTime(60_000);
    expect(back.paused).toMatchObject({ byName: 'Ville' });
    ready(back, 2);
    expect(back.paused).toBeNull();
    clock.stop(back);

    told.length = 0;
    const lobby = roomOf(true);
    lobby.running = false;
    const same = restart(lobby, 2_000);
    comeBack(same, 1);
    vi.advanceTimersByTime(60_000);
    expect(told).toEqual(['regrouped']);
    expect([same.paused, same.scheduled, same.expected]).toEqual([null, null, undefined]);
  });
});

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

  it('one who does not answer is left behind after a while, and waited for again only after doing something', () => {
    const room = roomOf(true, true, true);
    clock.schedule(room, 'second', 1000);
    clock.pause(room, 'Ville');
    clock.setReady(room, 1, true);
    // One of three is not enough to decide for the others
    expect(clock.pauseInfo(room)).toMatchObject({ ready: [1], goOnInMs: null });
    vi.advanceTimersByTime(10_000);
    clock.setReady(room, 2, true);
    expect(clock.pauseInfo(room)?.goOnInMs).toBe(GO_ON.afterMs);
    // Pressing again does not start the wait again
    vi.advanceTimersByTime(20_000);
    clock.setReady(room, 1, true);
    expect(clock.pauseInfo(room)?.goOnInMs).toBe(GO_ON.afterMs - 20_000);
    clock.goOnWithout(room, 1);
    expect(room.paused).not.toBeNull();
    vi.advanceTimersByTime(10_000);
    clock.goOnWithout(room, 3); // not ready, so may not decide
    expect(room.paused).not.toBeNull();
    clock.goOnWithout(room, 1);
    expect([room.paused, [...room.away!]]).toEqual([null, [3]]);
    vi.advanceTimersByTime(1000);
    expect(told[told.length - 1]).toBe('second');

    // The next pause does not wait for the same player...
    clock.pause(room, 'Matti');
    clock.setReady(room, 1, true);
    clock.setReady(room, 2, true);
    expect(room.paused).toBeNull();
    // ...until the player is back
    room.away!.delete(3);
    clock.pause(room, 'Aino');
    clock.setReady(room, 1, true);
    clock.setReady(room, 2, true);
    expect(room.paused).not.toBeNull();
    clock.stop(room);
    expect(room.away).toBeUndefined();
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
