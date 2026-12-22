// The clock and the pause of a room, shared by the flag quiz and the trivia show.
//
// A game goes on in timed steps, and one of them at a time is waited for. The room knows the next step by its name and not
// as a function, so the state of a room is only data: it can be looked at in a test and saved.

export interface Pause {
  byName: string;
  // Who is ready to go on
  ready: Set<number>;
  at: number;
  // What was left of the wait for the next step
  remainingMs: number;
}

export interface RoomWithClock<Step extends string> {
  players: Map<number, { userId: number; sockets: Set<string> }>;
  timer?: NodeJS.Timeout;
  scheduled: { step: Step; dueAt: number } | null;
  paused: Pause | null;
}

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
}

export function createClock<Room extends RoomWithClock<Step>, Step extends string>() {
  let course: Course<Room, Step> | null = null;

  // Goes to a step at once
  const go = (room: Room, step: Step) => course!.steps[step](room);

  function schedule(room: Room, step: Step, ms: number) {
    clearTimeout(room.timer);
    room.scheduled = { step, dueAt: Date.now() + ms };
    room.timer = setTimeout(() => { room.scheduled = null; go(room, step); }, ms);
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
    },

    // Anyone can stop the game
    pause(room: Room, byName: string) {
      if (room.paused || !course!.isRunning(room)) return;
      clearTimeout(room.timer);
      const remainingMs = room.scheduled ? Math.max(0, room.scheduled.dueAt - Date.now()) : 0;
      room.paused = { byName, ready: new Set(), at: Date.now(), remainingMs };
      course!.paused(room);
    },

    // The game goes on when everyone who is present is ready. An empty room waits for somebody to come back.
    checkAllReady(room: Room) {
      const { paused } = room;
      const present = connectedPlayers(room);
      if (!paused || present.length === 0 || !present.every(p => paused.ready.has(p.userId))) return;
      room.paused = null;
      course!.shift(room, Date.now() - paused.at);
      if (room.scheduled) schedule(room, room.scheduled.step, paused.remainingMs);
      course!.resumed(room);
    },
  };
}
