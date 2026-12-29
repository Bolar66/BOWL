import { describe, expect, it } from 'vitest';
import { MOVE_MS, poseOf, type Move } from '../../src/cards/moves';

const ALL = Object.keys(MOVE_MS) as Move[];

describe('how the cards move', () => {
  it.each(ALL)('%s begins where the card is and ends flat in its place', move => {
    const [start, end] = [poseOf(move, 0), poseOf(move, 1)];
    expect(start.along).toBeCloseTo(0);
    expect(start.lift).toBeCloseTo(0);
    expect(end).toEqual({ along: 1, lift: 0, spin: 0, flip: 0, grow: 0 });
    // There is no jump at the end either
    const late = poseOf(move, 0.999);
    expect(late.along).toBeGreaterThan(0.98);
    expect(late.lift + Math.abs(late.spin) + Math.abs(late.flip) + late.grow).toBeLessThan(0.03);
  });

  it('a card that only makes room does not rise from the table', () => {
    for (const k of [0.1, 0.5, 0.9]) expect(poseOf('slide', k)).toMatchObject({ lift: 0, spin: 0, flip: 0, grow: 0 });
  });

  it('a card is lifted the highest before it is hit down', () => {
    expect(poseOf('slam', 0.7).lift).toBeGreaterThan(poseOf('throw', 0.5).lift);
    expect(poseOf('slam', 0.7).along).toBeCloseTo(1);
  });

  it('a reverse card goes around the other way in the other direction', () => {
    expect(poseOf('reverse', 0.4, 1).spin).toBeCloseTo(-poseOf('reverse', 0.4, -1).spin);
  });
});
