import { describe, expect, it } from 'vitest';
import { checkOpeningAnswer, countBalls, drawOpening, openingOrder, TOO_EARLY } from '../../src/games/trivia/opening';
import { BALL_STICK, OPENINGS, type OpeningKind } from '../../../shared/trivia';

const given = (answers: Record<number, [value: number, elapsedMs?: number]>) =>
  new Map(Object.entries(answers).map(([id, [value, elapsedMs = 0]]) => [Number(id), { value, elapsedMs }]));
const ids = (order: { userId: number }[]) => order.map(o => o.userId);

describe('the contest for the first turn', () => {
  it('all three contests come before any of them comes again', () => {
    let left: OpeningKind[] = [];
    for (let round = 0; round < 5; round++) {
      const kinds = OPENINGS.map(() => { const drawn = drawOpening(left); left = drawn.left; return drawn.kind; });
      expect(kinds.sort()).toEqual([...OPENINGS].sort());
    }
  });

  it('the balls always fit on the measuring stick', () => {
    for (let i = 0; i < 200; i++) {
      const balls = countBalls();
      expect(balls).toBeGreaterThan(BALL_STICK.min + 10);
      expect(balls).toBeLessThan(BALL_STICK.max - 10);
    }
  });

  it('the closest guess starts, the faster one of two equally close, and without a guess one goes last', () => {
    const order = openingOrder('guess', [1, 2, 3, 4], given({ 1: [30], 2: [18, 900], 3: [22, 400] }), 20);
    expect(order).toEqual([{ userId: 3, value: 22 }, { userId: 2, value: 18 }, { userId: 1, value: 30 }, { userId: 4, value: null }]);
  });

  it('the fastest press starts, and one who pressed too early goes to the back of the line', () => {
    expect(ids(openingOrder('buzzer', [1, 2, 3, 4], given({ 1: [410], 2: [TOO_EARLY], 3: [290] }), null))).toEqual([3, 1, 4, 2]);
  });

  it('a draw gives everyone the first place about equally often', () => {
    const wins = new Map<number, number>();
    for (let i = 0; i < 3000; i++) {
      const [first] = ids(openingOrder('luck', [1, 2, 3], new Map(), null));
      wins.set(first!, (wins.get(first!) ?? 0) + 1);
    }
    for (const id of [1, 2, 3]) expect(wins.get(id)! / 3000).toBeCloseTo(1 / 3, 1);
  });

  it('an answer from a browser is checked', () => {
    expect(checkOpeningAnswer('guess', 41, null)).toBeNull();
    expect(checkOpeningAnswer('guess', 24, null)).toBe(24);
    // Before the green light every press is too early, whatever time the browser claims
    expect(checkOpeningAnswer('buzzer', 200, null)).toBe(TOO_EARLY);
    expect(checkOpeningAnswer('buzzer', TOO_EARLY, 50)).toBe(TOO_EARLY);
    // The time cannot be shorter than a human can react or longer than the light has been green
    expect(checkOpeningAnswer('buzzer', 1, 900)).toBe(100);
    expect(checkOpeningAnswer('buzzer', 350, 480)).toBe(350);
    expect(checkOpeningAnswer('buzzer', 5000, 480)).toBe(480);
    expect(checkOpeningAnswer('luck', 1, null)).toBeNull();
  });
});
