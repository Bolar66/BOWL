import { describe, expect, it } from 'vitest';
import { drawBracket, isMatch, matchesOf } from '../../../shared/knockout';
import { bracketLayout, BOWL_RATIO } from '../../src/components/knockout/bracketLayout';

// The space for the bracket on phones, on a phone on its side, on a tablet and on a computer
const SPACES = [[288, 330], [328, 390], [358, 520], [398, 660], [340, 285], [470, 300], [720, 640], [960, 430], [1100, 560]] as const;
const GROUPS = [3, 4, 5, 6, 7, 8];
const cases = SPACES.flatMap(([w, h]) => GROUPS.map(n => [w, h, n] as const));

describe('the layout of the bracket', () => {
  it.each(cases)('%i × %i with %i players: everything fits and nothing is on top of another', (w, h, n) => {
    const bracket = drawBracket(Array.from({ length: n }, (_, i) => i + 1));
    const layout = bracketLayout(w, h, bracket);
    const plates = matchesOf(bracket).filter(m => m > 1).map(m => layout.plates[m]!);
    for (const p of plates) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(w);
      expect(p.y + p.h).toBeLessThanOrEqual(layout.bowl.y);
    }
    for (const [i, a] of plates.entries()) {
      for (const b of plates.slice(i + 1)) {
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
    }
    expect(layout.bowl.y + layout.bowl.h).toBeLessThanOrEqual(h + 1);
    expect(layout.bowl.h).toBeCloseTo(layout.bowl.w * BOWL_RATIO);
  });

  it.each(GROUPS)('%i players: everybody has a place on a plate or on the rim of the bowl', n => {
    const bracket = drawBracket(Array.from({ length: n }, (_, i) => i + 1));
    const layout = bracketLayout(358, 520, bracket);
    for (const [place, id] of bracket.entries()) {
      if (id === null) continue;
      const { x, y } = layout.spots[place]!;
      if (place < 4) { expect(y).toBeLessThan(layout.bowl.y); continue; }
      const plate = layout.plates[place >> 1]!;
      expect(isMatch(bracket, place >> 1)).toBe(true);
      expect(x > plate.x && x < plate.x + plate.w && y > plate.y && y < plate.y + plate.h).toBe(true);
    }
  });
});
