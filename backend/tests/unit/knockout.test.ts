import { describe, expect, it } from 'vitest';
import {
  bestGuessers, drawBracket, isMatch, matchesOf, placeAfter, playersOf, sideOf, stageOf,
} from '../../../shared/knockout';

const people = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

// Plays the bracket to the end: the one with the bigger number always wins
function play(count: number) {
  const bracket = drawBracket(people(count));
  const played: [number, number][] = [];
  for (const match of matchesOf(bracket)) {
    const players = playersOf(bracket, match);
    played.push(players);
    bracket[match] = Math.max(...players);
  }
  return { bracket, played };
}

describe('the bracket', () => {
  it.each([3, 4, 5, 6, 7, 8])('with %i players everyone has a place, everyone but the winner loses once, and there is one final', count => {
    const start = drawBracket(people(count));
    expect(start.filter(id => id !== null).sort((a, b) => a! - b!)).toEqual(people(count));
    const { bracket, played } = play(count);
    expect(played).toHaveLength(count - 1);
    expect(played.flat().every(Number.isInteger)).toBe(true);
    expect(bracket[1]).toBe(count);
    const losers = played.map(([a, b]) => Math.min(a, b));
    expect(losers.sort((a, b) => a - b)).toEqual(people(count - 1));
    expect(matchesOf(bracket)[count - 2]).toBe(1);
  });

  it('nobody goes straight past more than one round, and those who do are spread', () => {
    expect(drawBracket(people(5))).toEqual([null, null, null, null, 1, 2, 3, 4, null, null, null, null, null, null, 5, null].map((_, i) => (
      { 4: 1, 5: 2, 6: 3, 14: 4, 15: 5 }[i] ?? null)));
    // Six: one on each half goes straight
    const six = drawBracket(people(6));
    expect([4, 5, 6, 7].map(m => isMatch(six, m))).toEqual([false, true, false, true]);
    expect(matchesOf(six)).toEqual([5, 7, 2, 3, 1]);
    expect(matchesOf(drawBracket(people(3)))).toEqual([3, 1]);
  });

  it('tells the side, the stage and the final place', () => {
    const four = drawBracket(people(4));
    expect([sideOf(four, 2, 1), sideOf(four, 2, 2), sideOf(four, 2, 3)]).toEqual([0, 1, null]);
    expect([1, 2, 3, 4, 7].map(stageOf)).toEqual(['final', 'semi', 'semi', 'quarter', 'quarter']);
    expect([1, 2, 7].map(placeAfter)).toEqual([2, 3, 5]);
  });
});

describe('the best guessers', () => {
  it('have the most right, and of these the fewest guesses', () => {
    expect(bestGuessers({ 1: { right: 3, of: 5 }, 2: { right: 3, of: 4 }, 3: { right: 2, of: 2 }, 4: { right: 3, of: 4 } })).toEqual([2, 4]);
    expect(bestGuessers({ 1: { right: 0, of: 5 } })).toEqual([]);
    expect(bestGuessers({})).toEqual([]);
  });
});
