import { describe, expect, it } from 'vitest';
import { pileSpots } from '../../src/components/roundPile';

const LEFT = { x: -130, y: 0 }, RIGHT = { x: 130, y: 0 }, ABOVE = { x: 0, y: -160 }, BELOW = { x: 0, y: 160 };

describe('pileSpots', () => {
  it('puts the only winner nearest to the middle and larger than the beaten hand', () => {
    const [winner, beaten] = pileSpots([{ from: LEFT, winner: true }, { from: RIGHT, winner: false }]);
    expect(Math.abs(winner!.x)).toBeLessThan(Math.abs(beaten!.x));
    expect(winner!.scale).toBeGreaterThan(beaten!.scale);
  });

  it('leaves the beaten hand on the side of its own player', () => {
    const [, right] = pileSpots([{ from: LEFT, winner: true }, { from: RIGHT, winner: false }]);
    const [left] = pileSpots([{ from: LEFT, winner: false }, { from: RIGHT, winner: true }]);
    expect(right!.x).toBeGreaterThan(20);
    expect(left!.x).toBeLessThan(-20);
  });

  it('turns a hand from above or below to the side, where it can be seen', () => {
    for (const from of [ABOVE, BELOW]) {
      const [beaten] = pileSpots([{ from, winner: false }, { from: { x: 0, y: -from.y }, winner: true }]);
      expect(Math.abs(beaten!.x)).toBeGreaterThan(20);
    }
  });

  it('keeps the pile of three winners inside a narrow bowl', () => {
    const cards = [LEFT, ABOVE, RIGHT].map(from => ({ from, winner: true }));
    const spots = pileSpots([...cards, { from: BELOW, winner: false }]);
    for (const { x, scale } of spots) expect(Math.abs(x) + (72 * scale) / 2).toBeLessThan(175);
  });

  it('gives every card a place of its own', () => {
    const cards = [{ from: ABOVE, winner: false }, { from: LEFT, winner: true }, { from: RIGHT, winner: true }, { from: BELOW, winner: false }];
    const spots = pileSpots(cards).map(s => `${Math.round(s.x)},${Math.round(s.y)}`);
    expect(new Set(spots).size).toBe(cards.length);
  });
});
