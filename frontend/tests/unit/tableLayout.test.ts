import { describe, expect, it } from 'vitest';
import { computeLayout, fits } from '../../src/components/tableLayout';

// Field sizes left for the table: phones from the smallest up, a tablet and computers
const FIELDS = [
  [288, 372], [343, 420], [358, 560], [380, 640], [398, 690], [600, 700], [736, 760], [900, 420], [928, 470], [1080, 560], [1080, 900],
] as const;

describe('computeLayout', () => {
  for (const [w, h] of FIELDS) {
    for (const count of [1, 2, 3, 4]) {
      it(`${w}×${h} with ${count} players: nothing overlaps or goes outside the field`, () => {
        const layout = computeLayout(w, h, count);
        expect(layout.seats).toHaveLength(count);
        expect(fits(layout, w, h)).toBe(true);
      });
      it(`${w}×${h} with ${count} players: the puppets have room, or there are none`, () => {
        const layout = computeLayout(w, h, count, true);
        expect(fits(layout, w, h)).toBe(true);
        expect(layout.scale).toBeGreaterThanOrEqual(computeLayout(w, h, count).scale * 0.72);
        // On the smallest phone there is room for two
        expect(layout.puppets).toBe(w > 300 || count <= 2);
      });
    }
  }

  it('the own seat is at the bottom, and two players on a wide table face each other', () => {
    const phone = computeLayout(358, 560, 2);
    expect(phone.seats[0]!.plate.y).toBeGreaterThan(phone.center.y);
    expect(phone.seats[1]!.plate.y).toBeLessThan(phone.center.y);
    const computer = computeLayout(1080, 560, 2);
    expect(computer.seats[0]!.plate).toMatchObject({ y: computer.center.y });
    expect(computer.seats[0]!.plate.x).toBeLessThan(computer.center.x);
    expect(computer.seats[1]!.plate.x).toBeGreaterThan(computer.center.x);
  });

  it('uses the space of a large screen and keeps the names readable on a small one', () => {
    expect(computeLayout(1080, 560, 2).scale).toBeGreaterThan(1.4);
    expect(computeLayout(288, 372, 4).plateScale).toBeGreaterThanOrEqual(0.88);
  });

  it('a field that has not been measured yet gives no invalid numbers', () => {
    const { seats, bowl } = computeLayout(0, 0, 4);
    expect([bowl.left, bowl.top, ...seats.flatMap(s => [s.plate.x, s.plate.y, s.card.x, s.card.y])].every(Number.isFinite)).toBe(true);
  });
});
