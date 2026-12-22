import { BOOSTS, CHIPS, type ChipReason, type QuestionKind } from '../../../../shared/trivia';
import type { Result } from './kinds';
import { isGood } from './pots';
import { pickOne, secureRandom, type Random } from './random';

// Trivia quiz: how the players earn chips and boosts for the pots, as pure functions. The values are in
// shared/trivia.ts.

// A completely right answer, which counts for a streak and for the fastest answer. An exact guess on the measuring stick
// is so rare that the closest one is enough. A player alone has nobody to be closer than, so a good guess will do.
export function isFull(result: Result | undefined, kind: QuestionKind, alone: boolean): boolean {
  if (!result) return false;
  return result.correct || (kind === 'number' && (alone ? isGood(result) : result.closest));
}

export interface Streak { streak: number; boost: number }

const LONGEST_STREAK = Math.max(...Object.keys(BOOSTS).map(Number));

// The streak after an answer. A player holds one boost at a time, and a longer streak changes it to a bigger one. After
// the longest streak the counting starts again. A boost is of no use without a turn to choose.
export function nextStreak({ streak, boost }: Streak, full: boolean, hasTurn: boolean): Streak & { gained: number } {
  if (!full) return { streak: 0, boost, gained: 0 };
  const length = streak + 1;
  const gained = hasTurn ? BOOSTS[length] ?? 0 : 0;
  return { streak: length === LONGEST_STREAK ? 0 : length, boost: Math.max(boost, gained), gained };
}

export interface EarnedChip { userId: number; value: number; reason: ChipReason }

const earned = (userId: number, reason: ChipReason): EarnedChip => ({ userId, value: CHIPS[reason], reason });

export const startersChip = (userId: number) => earned(userId, 'start');

// The chips for the break after a question: one for the fastest right answer, and after every lap one for the player in
// the last place. When several share it, one of them is drawn.
export function chipsAfter(
  fullAnswers: ReadonlyMap<number, { elapsedMs: number }>, scores: ReadonlyMap<number, number>, lapEnded: boolean, random: Random = secureRandom,
): EarnedChip[] {
  const chips: EarnedChip[] = [];
  if (lapEnded && scores.size > 1) {
    const lowest = Math.min(...scores.values());
    chips.push(earned(pickOne([...scores].filter(([, score]) => score === lowest), random)[0], 'last'));
  }
  const fastest = [...fullAnswers].sort((a, b) => a[1].elapsedMs - b[1].elapsedMs)[0];
  if (fastest) chips.push(earned(fastest[0], 'fastest'));
  return chips;
}
