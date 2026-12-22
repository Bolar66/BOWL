import { BALL_STICK, OPENINGS, type OpeningKind } from '../../../../shared/trivia';
import type { GivenAnswer } from './kinds';
import { pickOne, secureRandom, shuffle, type Random } from './random';

// Trivia quiz: the small contest that decides who chooses the first topic, as pure functions. It gives the whole order
// of the turns. The first place is not much of an advantage in itself (turns.ts), so the starter also drops the first
// chip.

// A press before the green light
export const TOO_EARLY = -1;
// Nobody reacts faster than this, so a smaller time from a browser is not true
const FASTEST_PRESS_MS = 100;

const FEWEST_BALLS = 12;
const MOST_BALLS = 26;
export const countBalls = (random: Random = secureRandom) => FEWEST_BALLS + random(MOST_BALLS - FEWEST_BALLS + 1);

// All three contests come before any of them comes again in the same room
export function drawOpening(left: readonly OpeningKind[], random: Random = secureRandom): { kind: OpeningKind; left: OpeningKind[] } {
  const from = left.length > 0 ? left : OPENINGS;
  const kind = pickOne(from, random);
  return { kind, left: from.filter(k => k !== kind) };
}

// An answer from a browser, or null if it is not possible. The browser measures the time of a press itself, because
// otherwise a slow connection would lose the contest. The server still knows when the light turned green, so the time
// cannot be longer than that, or shorter than a human can react.
export function checkOpeningAnswer(kind: OpeningKind, value: number, sinceGreenMs: number | null): number | null {
  if (kind === 'guess') return value >= BALL_STICK.min && value <= BALL_STICK.max ? value : null;
  if (kind === 'buzzer') return sinceGreenMs === null || value < 0 ? TOO_EARLY : Math.max(FASTEST_PRESS_MS, Math.min(value, sinceGreenMs));
  return null;
}

export interface Placed { userId: number; value: number | null }

// The starter first. A draw decides between those who did not answer.
export function openingOrder(
  kind: OpeningKind, players: readonly number[], answers: ReadonlyMap<number, GivenAnswer>, balls: number | null, random: Random = secureRandom,
): Placed[] {
  const placed = shuffle(players, random).map(userId => {
    const answer = answers.get(userId);
    return { userId, value: answer ? (answer.value as number) : null, elapsedMs: answer?.elapsedMs ?? 0 };
  });
  // The smaller the better: how far the guess was, or how long the press took. Too early is worse than no press at all.
  const cost = (value: number | null) => {
    if (kind === 'luck') return 0;
    if (value === null) return 1e6;
    if (kind === 'guess') return Math.abs(value - balls!);
    return value === TOO_EARLY ? 1e7 : value;
  };
  return placed
    .sort((a, b) => cost(a.value) - cost(b.value) || a.elapsedMs - b.elapsedMs)
    .map(({ userId, value }) => ({ userId, value }));
}
