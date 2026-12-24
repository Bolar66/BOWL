import { describe, expect, it } from 'vitest';
import { throwOf, settle, speedFor, stoneOf } from '../../../shared/shuffleboard';
import { foresee } from '../../src/table/plan';
import { isWorthReplay, verdictOf, type Story } from '../../src/table/verdict';

const plain: Story = { team: 0, mine: true, rival: 'Otto', state: 'in', worth: 1, overEnd: false, missed: false, hanger: null, knocked: 0, lost: 0, leads: false, last: false };
const sign = (story: Partial<Story>) => verdictOf({ ...plain, ...story }).sign?.text ?? '';

describe('what the table says about a throw', () => {
  it('calls out a weight over the end, whoever threw it', () => {
    expect(sign({ hanger: 0, worth: 4 })).toMatch(/hanger/i);
    expect(verdictOf({ ...plain, mine: false, team: 1, hanger: 1, worth: 4 }).sign?.look).toBe('theirs');
  });
  it('tells who is ahead', () => {
    expect(sign({ leads: true })).toBe('You are ahead');
    expect(sign({ leads: true, mine: false, team: 1 })).toContain('Otto');
  });
  it('replays a special throw, but not a plain one', () => {
    expect(isWorthReplay({ ...plain, knocked: 2 }, true)).toBe(true);
    expect(isWorthReplay({ ...plain, knocked: 1 }, true)).toBe(false);
    expect(isWorthReplay({ ...plain, knocked: 2 }, false)).toBe(false);
  });
});

describe('what the camera knows before the weight stops', () => {
  const slide = (to: number, x = 0) => stoneOf(0, throwOf(x, 1.9, 0, speedFor(to - 1.9), 0));
  it('a hit on a weight in the way, and when it comes', () => {
    const waiting = slide(28);
    settle([waiting]);
    const plan = foresee([waiting, slide(31, waiting.x)]);
    expect(plan.hit?.step).toBeGreaterThan(100);
    expect(plan.hit?.y).toBeCloseTo(waiting.y, 0);
  });
  it('a fall over the end, when the throw is much too hard', () => {
    const plan = foresee([slide(40)]);
    expect(plan.falls).toMatchObject([{ index: 0 }]);
    expect(plan.edge).toBeNull();
  });
});
