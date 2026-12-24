// Knockout: a cup of rock-paper-scissors for a group that is too big for one table. Two play at a time, and the others watch
// and guess who goes through. This file has the bracket and what the players see of the cup. The hands and who beats whom are
// in kpsl.ts.

import type { Mode } from './kpsl';

export const KNOCKOUT_PLAYERS = { min: 3, max: 8 } as const;
// How many rounds a player has to win to go through
export const KNOCKOUT_WINS = [1, 2, 3];

export interface KnockoutSettings { mode: Mode; wins: number }
export const DEFAULT_KNOCKOUT: KnockoutSettings = { mode: 'classic', wins: 2 };

// The bracket is a tree in an array. Place 1 has the winner of the cup, places 2 and 3 the finalists, and the two that play
// for place n are in places 2n and 2n + 1. So the number of a match is the place that its winner gets. Place 0 is not used.
export type Bracket = (number | null)[];

export type Side = 0 | 1;
export const otherSide = (side: Side): Side => (side === 0 ? 1 : 0);

// The matches of the first round that are left out first, when there are too few players for all of them. The players who go
// straight to the next round are spread, so that two of them do not meet at once.
const LEFT_OUT = [0, 2, 1, 3];

// Puts the players in their places in the order in which they were drawn
export function drawBracket(players: number[]): Bracket {
  const size = players.length > 4 ? 8 : 4;
  const bracket: Bracket = Array<number | null>(size * 2).fill(null);
  const straight = LEFT_OUT.filter(i => i < size / 2).slice(0, size - players.length);
  const waiting = [...players];
  for (let i = 0; i < size / 2; i++) {
    const match = size / 2 + i;
    if (straight.includes(i)) { bracket[match] = waiting.shift() ?? null; continue; }
    bracket[match * 2] = waiting.shift() ?? null;
    bracket[match * 2 + 1] = waiting.shift() ?? null;
  }
  return bracket;
}

const firstRound = (bracket: Bracket) => bracket.length / 4;

// Is there a match for this place, or did a player go straight to it?
export const isMatch = (bracket: Bracket, place: number) =>
  place >= 1 && place < firstRound(bracket) * 2 && (place < firstRound(bracket) || bracket[place * 2] !== null);

// The matches in the order in which they are played: a round at a time from left to right, and the final last
export function matchesOf(bracket: Bracket): number[] {
  const matches: number[] = [];
  for (let from = firstRound(bracket); from >= 1; from /= 2) {
    for (let place = from; place < from * 2; place++) if (isMatch(bracket, place)) matches.push(place);
  }
  return matches;
}

export const playersOf = (bracket: Bracket, match: number): [number, number] => [bracket[match * 2]!, bracket[match * 2 + 1]!];
export const sideOf = (bracket: Bracket, match: number, userId: number): Side | null => {
  const at = playersOf(bracket, match).indexOf(userId);
  return at === -1 ? null : (at as Side);
};

export type Stage = 'final' | 'semi' | 'quarter';
export const stageOf = (match: number): Stage => (match === 1 ? 'final' : match < 4 ? 'semi' : 'quarter');

// The final place of a player who lost this match: second, third (two of them) or fifth
export const placeAfter = (match: number) => ({ final: 2, semi: 3, quarter: 5 })[stageOf(match)];

// How a match ended. walkover = the other player was not here, lots = neither of them was picking.
export type EndedBy = 'win' | 'walkover' | 'lots';
export interface MatchResult { score: [number, number]; by: EndedBy }

// draw = the names are being drawn, break = the next match is shown and the others guess, pick = a round is running,
// shown = both hands are on the table
export type KnockoutPhase = 'lobby' | 'draw' | 'break' | 'pick' | 'shown' | 'over';

// The hands of a round. winner is null in a draw, and through is told when this round decided the match.
export interface Shown {
  hands: [string | null, string | null];
  winner: Side | null;
  through: EndedBy | null;
}

// How many matches a player has guessed, and how many of the guesses were right
export interface GuessTally { right: number; of: number }

// The cup as everybody sees it. A hand is not told before both of them are shown, only that it has been picked. In the same
// way a guess is not told before the match begins.
export interface KnockoutView {
  bracket: Bracket;
  results: Record<number, MatchResult>;
  // The match that is played now or next. Null when nothing has been drawn.
  match: number | null;
  score: [number, number];
  round: number;
  picked: [boolean, boolean];
  shown: Shown | null;
  guessed: number[];
  guesses: Record<number, Side> | null;
  tally: Record<number, GuessTally>;
  // The time of the present phase, when it has one
  clock: { totalMs: number; remainingMs: number } | null;
}

// Those who guessed best: the most right, and of these the ones who needed the fewest guesses. Nobody, if nobody was right.
export function bestGuessers(tally: Record<number, GuessTally>): number[] {
  const all = Object.entries(tally).filter(([, t]) => t.right > 0);
  const right = Math.max(0, ...all.map(([, t]) => t.right));
  const best = all.filter(([, t]) => t.right === right);
  const of = Math.min(...best.map(([, t]) => t.of));
  return best.filter(([, t]) => t.of === of).map(([id]) => Number(id));
}
