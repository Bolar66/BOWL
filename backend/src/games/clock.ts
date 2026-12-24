import { logger } from '../utils/logger';
import { goOnInMs, leftBehind } from './goOn';

// The clock and the pause of a room, shared by the flag quiz and the trivia show.
//
// A game goes on in timed steps, and one of them at a time is waited for. The room knows the next step by its name and not
// as a function, so the state of a room is only data: it can be looked at in a test and saved.

export interface Pause {
  byName: string;
  // Who is ready to go on, and when the last one of them said so
  ready: Set<number>;
  readyAt?: number;
  at: number;
  // What was left of the wait for the next step
  remainingMs: number;
  // The server was restarted in the middle of the game. It goes on by itself when the players are back.
  byRestart?: boolean;
}

export interface RoomWithClock<Step extends string> {
  players: Map<number, { userId: number; sockets: Set<string> }>;
  timer?: NodeJS.Timeout;
  scheduled: { step: Step; dueAt: number } | null;
  paused: Pause | null;
  // After a restart: the players who were here before it and have not come back yet
  expected?: Set<number>;
  // The players without whom the others have gone on (games/goOn.ts). They are not waited for in a pause.
  away?: Set<number>;
}

// How long the others are waited for after a restart, and the moment to find one's place when everyone is back
export const RETURN = { waitMs: 20_000, settleMs: 1_500 };

export function connectedPlayers<P extends { sockets: Set<string> }>(room: { players: Map<number, P> }): P[] {
  return [...room.players.values()].filter(p => p.sockets.size > 0);
}

interface Course<Room, Step extends string> {
  // What happens in each step
  steps: Record<Step, (room: Room) => void>;
  isRunning: (room: Room) => boolean;
  // The game stopped: tell the players
  paused: (room: Room) => void;
  // The game goes on. shift moves the times of the present step forward, so that nobody loses time because of the pause.
  shift: (room: Room, pausedMs: number) => void;
  resumed: (room: Room) => void;
  // After a restart nobody is waited for any more
  regrouped: (room: Room) => void;
}

export function createClock<Room extends RoomWithClock<Step>, Step extends string>() {
  let course: Course<Room, Step> | null = null;

  // Goes to a step at once
  const go = (room: Room, step: Step) => course!.steps[step](room);

  // An error in one room must not bring down the server, and with it the games of the others
  function goSafely(room: Room, step: Step) {
    try { go(room, step); } catch (err) { logger.error({ err, step }, 'a step of a game failed'); }
  }

  function schedule(room: Room, step: Step, ms: number) {
    clearTimeout(room.timer);
    room.scheduled = { step, dueAt: Date.now() + ms };
    room.timer = setTimeout(() => { room.scheduled = null; goSafely(room, step); }, ms);
  }

  // The game goes on when everyone who is present is ready. An empty room waits for somebody to come back, and after a restart
  // the others are waited for.
  function checkAllReady(room: Room) {
    const { paused } = room;
    const present = connectedPlayers(room);
    if (!paused || room.expected || present.length === 0 || !present.every(p => paused.ready.has(p.userId))) return;
    room.paused = null;
    course!.shift(room, Date.now() - paused.at);
    if (room.scheduled) schedule(room, room.scheduled.step, paused.remainingMs);
    course!.resumed(room);
  }

  const waiting = (room: Room, { ready, readyAt }: Pause) =>
    ({ waitedFor: connectedPlayers(room).map(p => p.userId).filter(id => !room.away?.has(id)), ready, readyAt });

  // After a restart: everyone is back, or the rest are not waited for
  function goOn(room: Room) {
    delete room.expected;
    course!.regrouped(room);
    if (room.paused?.byRestart) for (const p of connectedPlayers(room)) room.paused.ready.add(p.userId);
    checkAllReady(room);
  }

  return {
    // The steps are given afterwards, because they use the clock themselves
    define(definition: Course<Room, Step>) { course = definition; },
    go,
    schedule,

    stop(room: Room) {
      clearTimeout(room.timer);
      room.scheduled = null;
      room.paused = null;
      delete room.expected;
      delete room.away;
    },

    // Anyone can stop the game
    pause(room: Room, byName: string) {
      if (room.paused || !course!.isRunning(room)) return;
      clearTimeout(room.timer);
      const remainingMs = room.scheduled ? Math.max(0, room.scheduled.dueAt - Date.now()) : 0;
      room.paused = { byName, ready: new Set(room.away), at: Date.now(), remainingMs };
      course!.paused(room);
    },

    // The present step lasts longer after all
    extend(room: Room, ms: number) {
      if (room.paused) room.paused.remainingMs += ms;
      else if (room.scheduled) schedule(room, room.scheduled.step, room.scheduled.dueAt - Date.now() + ms);
    },

    checkAllReady,

    // A player is ready to go on after a pause, or not after all
    setReady(room: Room, userId: number, ready: boolean) {
      const { paused } = room;
      if (!paused || !room.players.has(userId)) return;
      if (!ready) paused.ready.delete(userId);
      else if (!paused.ready.has(userId)) {
        paused.ready.add(userId);
        paused.readyAt = Date.now();
      }
      course!.paused(room);
      checkAllReady(room);
    },

    // The players who are ready go on without the rest
    goOnWithout(room: Room, userId: number) {
      if (!room.paused) return;
      const missing = leftBehind(waiting(room, room.paused), userId);
      if (missing.length === 0) return;
      room.away = new Set([...(room.away ?? []), ...missing]);
      for (const id of missing) room.paused.ready.add(id);
      checkAllReady(room);
    },

    // How long until the next step, also when the clock has been stopped
    nextInMs(room: Room) {
      return room.paused?.remainingMs ?? Math.max(0, (room.scheduled?.dueAt ?? 0) - Date.now());
    },

    // The pause as the players see it
    pauseInfo(room: Room) {
      const { paused } = room;
      return paused && { byName: paused.byName, ready: [...paused.ready], total: connectedPlayers(room).length, goOnInMs: goOnInMs(waiting(room, paused)) };
    },

    // The server stops: the state of the room for the next one (games/savedRooms.ts). The chat is not saved.
    freeze(room: Room): object {
      const expected = new Set(connectedPlayers(room).map(p => p.userId));
      if (!room.paused && course!.isRunning(room)) {
        this.pause(room, '');
        room.paused!.byRestart = true;
      }
      clearTimeout(room.timer);
      return { ...room, timer: undefined, expected, chat: [], players: new Map([...room.players].map(([id, p]) => [id, { ...p, sockets: new Set() }])) };
    },

    // The next server has the room again
    wait(room: Room) {
      clearTimeout(room.timer);
      room.timer = setTimeout(() => goOn(room), RETURN.waitMs);
    },

    // A player joined the room. After a restart the game goes on a moment after the last one has come back.
    arrived(room: Room, userId: number) {
      if (!room.expected?.delete(userId) || room.expected.size > 0) return;
      clearTimeout(room.timer);
      room.timer = setTimeout(() => goOn(room), RETURN.settleMs);
    },
  };
}

export type RoomClock<Room extends RoomWithClock<string>> = ReturnType<typeof createClock<Room, string>>;
