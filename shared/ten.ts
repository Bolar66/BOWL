import { saidOne, type Line } from './speech';

// Ten Bowls, the other game of the trivia show: one question and ten bowls upside down on a table, each with an answer
// under it. Some of the answers are right. In turns the players open a bowl or stop: a right answer gives points, and a
// wrong one takes all that the player had collected at this table. Used by both the server and the user interface.

export const BOWLS = 10;

// How many tables a game has: short, normal and long
export const TEN_COUNTS = [3, 5, 8];

// The easy answers go first, so each one that is found makes the next one more valuable
export const worthOf = (found: number) => 20 + found * 10;

// in = still plays at this table, safe = has stopped and keeps the points, out = opened a wrong one and lost them
export type SeatState = 'in' | 'safe' | 'out';
export interface Seat { userId: number; points: number; state: SeatState }

// slow = the time ran out or the player left, which is the same as stopping
export interface TableMove {
  kind: 'right' | 'wrong' | 'stop' | 'slow';
  userId: number;
  option: number | null;
  // What the bowl gave or took, or what was saved
  points: number;
}

export interface OpenedBowl { option: number; userId: number; right: boolean }

// A bowl is lifted slowly, so that everybody has time to be nervous
export const LIFT_MS = 900;

// The end of a table: the bowls that are left are opened, the explanation is told and the standings are shown. The server
// and the studio count the same steps, as in a reveal of the show (shared/trivia.ts).
export interface TableSteps {
  rest: number;
  fact: number;
  explain: number | null;
  standings: number | null;
  end: number;
}

export function tableSteps({ alone, last, letters, explainMs }: { alone: boolean; last: boolean; letters: number; explainMs: number }): TableSteps {
  const rest = 300;
  const toldAt = rest + saidOne('ten-rest', 'ten-all');
  const reading = letters > 0 ? 1_500 + letters * 50 : 0;
  const factEnds = explainMs > 0 ? toldAt + explainMs + 500 : Math.max(toldAt + 1_200, rest + 1_000 + reading);
  const standings = alone || last ? null : factEnds;
  return { rest, fact: rest + 1_000, explain: explainMs > 0 ? toldAt : null, standings, end: factEnds + (standings === null ? 0 : 4_200) };
}

// What the host tells before the first table
export const rulesOfTen = (alone: boolean): Line[] => ['ten-rules-1', alone ? 'ten-rules-me' : 'ten-rules-2'];
