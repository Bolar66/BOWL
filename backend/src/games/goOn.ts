// Going on without a player who does not answer: a pause in any game, and the ready check of rock-paper-scissors. Without this
// one phone left on a table would stop the game of the others for good.
//
// The player keeps the place in the game, is marked as away and is not waited for again before doing something.

export const GO_ON = { afterMs: 30_000 };
// The browser counts the time from the moment when the message arrives, and its clock may be a little ahead
const SLACK_MS = 500;

interface Waiting {
  // The players who are waited for (not the ones who are away already)
  waitedFor: number[];
  ready: Set<number>;
  // When the last one of them said to be ready
  readyAt: number | undefined;
}

// How soon the players who are ready may go on without the rest. Null = nobody is missing, or too few are ready: at least half
// have to be, so that one player in a hurry does not decide for everybody.
export function goOnInMs({ waitedFor, ready, readyAt }: Waiting): number | null {
  const present = waitedFor.filter(id => ready.has(id)).length;
  const missing = waitedFor.length - present;
  if (missing === 0 || present < missing || readyAt === undefined) return null;
  return Math.max(0, readyAt + GO_ON.afterMs - Date.now());
}

// The missing players, when the one who asks may go on without them now
export function leftBehind(waiting: Waiting, askedBy: number): number[] {
  const ms = goOnInMs(waiting);
  if (ms === null || ms > SLACK_MS || !waiting.ready.has(askedBy)) return [];
  return waiting.waitedFor.filter(id => !waiting.ready.has(id));
}
