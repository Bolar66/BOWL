import { reportFault } from '../monitoring/faults';
import { createServerClock } from './serverClock';

// Keeps the connection of a game steady on a phone, which moves from one network to another and puts pages to sleep.

// The server is asked for its time a few times at first and then regularly. If it says nothing for long, the connection is
// dead, although the device has not noticed it, and it is made again.
const FIRST_ASKS_MS = [0, 200, 500, 1_000, 2_000];
const ASK_EVERY_MS = 5_000;
const SILENCE_MS = 6_000;
// The connection has often died while the page slept, and the player is waiting for the game
const SILENCE_AFTER_SLEEP_MS = 3_000;
// The page has been in the background so long that something may have been missed
export const AWAY_MS = 1_000;

// Every message of a game has the time when the server sent it
export interface Sent { at?: number }

interface GameSocket {
  connected: boolean;
  // False when the server itself has closed or refused the connection
  active: boolean;
  io: { engine: { readyState?: string; close: () => void } };
  on: (event: 'connect', listener: () => void) => unknown;
  off: (event: 'connect', listener: () => void) => unknown;
}
type AskTime = (silenceMs: number, answer: (err: Error | null, now: number) => void) => void;

export interface SteadyConnection {
  // When a message was sent, on the clock of this device (performance.now). Null when it is not known yet.
  sentAt: (message: Sent | undefined) => number | null;
  // How long the message has been on its way, in milliseconds
  ageOf: (message: Sent | undefined) => number;
  stop: () => void;
}

// comeBack: what happened while the page was in the background is not played afterwards. The present state is asked for instead.
export function keepSteady(socket: GameSocket, askTime: AskTime, comeBack: () => void): SteadyConnection {
  const clock = createServerClock();
  let asks: ReturnType<typeof setTimeout>[] = [];
  let visits = 0;
  let hiddenAt = 0;
  // The way to the server that was open the last time, without the game being connected
  let unanswered: object | null = null;

  const ask = (silence = SILENCE_MS) => {
    const askedAt = performance.now();
    const visit = visits;
    askTime(silence, (err, now) => {
      // A page in the background may have slept in between
      if (visit !== visits || document.hidden) return;
      if (!err) clock.add(askedAt, now, performance.now());
      else if (socket.connected) { reportFault('silent'); socket.io.engine.close(); }
    });
  };
  const startAsking = (silence = SILENCE_MS) => {
    asks.forEach(clearTimeout);
    clock.forget();
    asks = FIRST_ASKS_MS.map(ms => setTimeout(() => ask(silence), ms));
  };
  const onConnect = () => startAsking();
  const regularly = setInterval(() => {
    if (document.hidden) return;
    if (socket.connected) { ask(); return; }
    // The way to the server is open, but its answer to the login was lost. Nobody would ask again.
    const { engine } = socket.io;
    const waiting = socket.active && engine?.readyState === 'open' ? engine : null;
    if (waiting && waiting === unanswered) waiting.close();
    unanswered = waiting;
  }, ASK_EVERY_MS);
  const onVisible = () => {
    if (document.hidden) { visits += 1; hiddenAt = Date.now(); return; }
    if (Date.now() - hiddenAt < AWAY_MS || !socket.connected) return;
    startAsking(SILENCE_AFTER_SLEEP_MS);
    comeBack();
  };
  document.addEventListener('visibilitychange', onVisible);
  socket.on('connect', onConnect);
  if (socket.connected) startAsking();

  const sentAt = (message: Sent | undefined) => {
    const known = typeof message?.at === 'number' ? clock.toPage(message.at) : null;
    return known === null ? null : Math.min(known, performance.now());
  };
  return {
    sentAt,
    ageOf: message => performance.now() - (sentAt(message) ?? performance.now()),
    stop() {
      document.removeEventListener('visibilitychange', onVisible);
      socket.off('connect', onConnect);
      clearInterval(regularly);
      asks.forEach(clearTimeout);
    },
  };
}
