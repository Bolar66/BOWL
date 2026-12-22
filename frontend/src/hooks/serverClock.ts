// The clock of the server on this device. The server puts its own time in every message, and with this the device knows
// how old a message is: one that was held up on the way does not leave the device behind the others.

const SAMPLES = 8;

export interface ServerClock {
  // An answer to "what time is it": when it was asked and got on this device, and what the server said
  add: (askedAt: number, serverTime: number, gotAt: number) => void;
  forget: () => void;
  // A time of the server on the clock of this device (performance.now), or null when it is not known yet
  toPage: (serverTime: number) => number | null;
}

export function createServerClock(): ServerClock {
  let samples: { offset: number; trip: number }[] = [];
  return {
    add(askedAt, serverTime, gotAt) {
      samples = [...samples, { offset: (askedAt + gotAt) / 2 - serverTime, trip: gotAt - askedAt }].slice(-SAMPLES);
    },
    forget() { samples = []; },
    toPage(serverTime) {
      if (samples.length === 0) return null;
      // The fastest answer tells the time best, because the least of its trip is unknown
      const best = samples.reduce((a, b) => (b.trip < a.trip ? b : a));
      return serverTime + best.offset;
    },
  };
}

// When a message was sent, and the moment when every device shows it
export interface Arrival { sentAt: number; due: number }

export interface Inbox {
  put: (run: () => void, due: number) => void;
  clear: () => void;
}

// Keeps the messages in their order, and gives each of them out when its time comes
export function createInbox(): Inbox {
  let waiting: { run: () => void; due: number }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  function deliver() {
    clearTimeout(timer);
    for (let next = waiting[0]; next; next = waiting[0]) {
      const wait = next.due - performance.now();
      if (wait > 2) { timer = setTimeout(deliver, wait); return; }
      waiting.shift();
      next.run();
    }
  }
  return {
    put(run, due) { waiting.push({ run, due }); deliver(); },
    clear() { waiting = []; clearTimeout(timer); },
  };
}
