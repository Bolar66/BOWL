import { describe, expect, it } from 'vitest';
import type { Result } from '../../src/games/trivia/kinds';
import { addToPot, emptyPots, growPots, isGood, POT_MAX, POT_STEP, settlePot } from '../../src/games/trivia/pots';
import { TOPICS } from '../../../shared/trivia';

const result = (points: number, more: Partial<Result> = {}): Result => ({ points, bonus: 0, correct: false, closest: false, ...more });
const right = result(130, { correct: true });
const wrong = result(0);

describe('pots', () => {
  it('start empty and grow while the topic is not chosen, but not forever', () => {
    let pots = emptyPots();
    expect(TOPICS.every(t => pots[t] === 0)).toBe(true);
    pots = growPots(pots, 'history', 'won');
    expect(pots).toEqual({ ...Object.fromEntries(TOPICS.map(t => [t, POT_STEP])), history: 0 });
    for (let i = 0; i < 20; i++) pots = growPots(pots, 'history', 'won');
    expect(TOPICS.filter(t => t !== 'history').every(t => pots[t] === POT_MAX)).toBe(true);
  });

  it('a pot that nobody won keeps growing, and an emptied one starts again from nothing', () => {
    const pots = { ...emptyPots(), sport: 100 };
    expect(growPots(pots, 'sport', 'kept').sport).toBe(120);
    for (const outcome of ['won', 'stolen', 'lost'] as const) expect(growPots(pots, 'sport', outcome).sport).toBe(0);
  });

  it('chips can raise a pot above the limit, and growing does not take them away', () => {
    const pots = addToPot({ ...emptyPots(), food: 190 }, 'food', 60);
    expect(pots.food).toBe(250);
    expect(growPots(pots, 'sport', 'won').food).toBe(250);
  });
});

describe('who gets the pot', () => {
  const hidden = [{ userId: 3, topic: 'sport', value: 40 }, { userId: 1, topic: 'sport', value: 20 }] as const;

  it('the chooser with a good answer takes all of it, whatever the others answered', () => {
    expect(settlePot(120, [], 1, new Map([[1, right], [2, right]]), false)).toEqual({ outcome: 'won', gains: new Map([[1, 120]]), opened: [] });
  });

  it('if the chooser fails or does not answer, the others who knew share it', () => {
    const stolen = { outcome: 'stolen', gains: new Map([[2, 60], [3, 60]]), opened: [] };
    expect(settlePot(120, [], 1, new Map([[1, wrong], [2, right], [3, right], [4, wrong]]), false)).toEqual(stolen);
    expect(settlePot(120, [], 1, new Map([[2, right], [3, right]]), false)).toEqual(stolen);
  });

  it('secret chips come out with the pot, and stay secret when nobody wins it', () => {
    expect(settlePot(120, hidden, 1, new Map([[1, right]]), false)).toEqual({ outcome: 'won', gains: new Map([[1, 180]]), opened: hidden });
    expect(settlePot(0, hidden, 1, new Map([[2, right], [3, right]]), false).gains).toEqual(new Map([[2, 30], [3, 30]]));
    expect(settlePot(120, hidden, 1, new Map([[1, wrong], [2, wrong]]), false)).toEqual({ outcome: 'kept', gains: new Map(), opened: [] });
  });

  it('stays in the ball if nobody knew, and is lost if the player is alone', () => {
    expect(settlePot(120, [], 1, new Map([[1, wrong], [2, wrong]]), false).outcome).toBe('kept');
    expect(settlePot(120, [], 1, new Map([[1, wrong]]), true)).toEqual({ outcome: 'lost', gains: new Map(), opened: [] });
    expect(settlePot(120, [], 1, new Map([[1, right]]), true).outcome).toBe('won');
  });

  it('a nearly right answer is good, but the bonus of the closest guess does not make it so', () => {
    expect(isGood(result(50))).toBe(true);
    expect(isGood(result(49))).toBe(false);
    expect(isGood(result(90, { bonus: 50, closest: true }))).toBe(false);
    expect(isGood(result(110, { bonus: 50, closest: true }))).toBe(true);
    expect(isGood(undefined)).toBe(false);
  });
});
