// The time of the game. It goes on one picture at a time, so it stands still during a pause and in the background. When the
// game jumps to another moment, everything that was waiting is forgotten and never goes on.

interface Wait { until: number; done: () => void; short: boolean }
interface Move { from: number; ms: number; draw: (k: number) => void; done: () => void }

export interface Timeline {
  now: () => number;
  wait: (ms: number) => Promise<void>;
  // A moment to look at what happened. hurry ends it.
  rest: (ms: number) => Promise<void>;
  hurry: () => void;
  // Moves something for a while: draw gets a number that goes from 0 to 1
  over: (ms: number, draw: (k: number) => void) => Promise<void>;
  run: (ms: number) => void;
  clear: () => void;
}

export function createTimeline(): Timeline {
  let now = 0;
  let waits: Wait[] = [];
  let moves: Move[] = [];
  const add = (ms: number, short: boolean) => new Promise<void>(done => { waits.push({ until: now + ms, done, short }); });
  return {
    now: () => now,
    wait: ms => add(ms, false),
    rest: ms => add(ms, true),
    hurry() { for (const w of waits) if (w.short) w.until = now; },
    over: (ms, draw) => new Promise(done => { moves.push({ from: now, ms, draw, done }); }),
    run(ms) {
      now += ms;
      const moving = moves;
      moves = [];
      for (const m of moving) {
        const k = Math.min(1, (now - m.from) / m.ms);
        m.draw(k);
        if (k < 1) moves.push(m);
        else m.done();
      }
      const due = waits.filter(w => w.until <= now);
      waits = waits.filter(w => w.until > now);
      for (const w of due) w.done();
    },
    clear() { waits = []; moves = []; },
  };
}
