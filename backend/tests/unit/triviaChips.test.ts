import { describe, expect, it } from 'vitest';
import type { Result } from '../../src/games/trivia/kinds';
import { chipsAfter, isFull, nextStreak, type Streak } from '../../src/games/trivia/chips';

const result = (points: number, more: Partial<Result> = {}): Result => ({ points, bonus: 0, correct: false, closest: false, ...more });

describe('a completely right answer', () => {
  it('is an exact one, and in an estimate also the closest one', () => {
    expect(isFull(result(120, { correct: true }), 'choice', false)).toBe(true);
    expect(isFull(result(67), 'pick', false)).toBe(false);
    expect(isFull(result(70, { bonus: 50, closest: true }), 'number', false)).toBe(true);
    expect(isFull(result(90), 'number', false)).toBe(false);
    expect(isFull(undefined, 'choice', false)).toBe(false);
  });

  it('alone nobody is closest, so a good estimate is enough', () => {
    expect(isFull(result(50), 'number', true)).toBe(true);
    expect(isFull(result(49), 'number', true)).toBe(false);
    expect(isFull(result(67), 'pick', true)).toBe(false);
  });
});

describe('streaks', () => {
  // The streak after every answer
  function play(answers: boolean[]) {
    let now: Streak = { streak: 0, boost: 0 };
    return answers.map(full => { const step = nextStreak(now, full, true); now = step; return step; });
  }

  it('three in a row give 60 and five give 100, and then the counting starts again', () => {
    const steps = play(Array(8).fill(true));
    expect(steps.map(s => s.gained)).toEqual([0, 0, 60, 0, 100, 0, 0, 60]);
    expect(steps.map(s => s.streak)).toEqual([1, 2, 3, 4, 0, 1, 2, 3]);
    // One boost at a time: the bigger one stays
    expect(steps.map(s => s.boost)).toEqual([0, 0, 60, 60, 100, 100, 100, 100]);
  });

  it('a wrong answer breaks the streak, but not a boost that was already earned', () => {
    expect(play([true, true, true, false, true])[4]).toEqual({ streak: 1, boost: 60, gained: 0 });
  });

  it('there is no boost without a turn to use it', () => {
    expect(nextStreak({ streak: 2, boost: 0 }, true, false)).toEqual({ streak: 3, boost: 0, gained: 0 });
  });
});

describe('earned chips', () => {
  const scores = new Map([[1, 300], [2, 120], [3, 250]]);

  it('the fastest completely right answer gives 20', () => {
    const full = new Map([[1, { elapsedMs: 4000 }], [3, { elapsedMs: 2500 }]]);
    expect(chipsAfter(full, scores, false)).toEqual([{ userId: 3, value: 20, reason: 'fastest' }]);
    expect(chipsAfter(new Map(), scores, false)).toEqual([]);
  });

  it('after a lap the player in the last place gets 60, also on top of the chip of the fastest', () => {
    expect(chipsAfter(new Map([[2, { elapsedMs: 900 }]]), scores, true)).toEqual([
      { userId: 2, value: 60, reason: 'last' }, { userId: 2, value: 20, reason: 'fastest' },
    ]);
    // Several in the last place: one of them is drawn
    const drawn = new Set(Array.from({ length: 60 }, () => chipsAfter(new Map(), new Map([[1, 0], [2, 0], [3, 50]]), true)[0]!.userId));
    expect(drawn).toEqual(new Set([1, 2]));
    expect(chipsAfter(new Map(), new Map([[1, 0]]), true)).toEqual([]);
  });
});
