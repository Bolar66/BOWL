import { describe, expect, it } from 'vitest';
import { DECK, faceOf, isWild } from '../../../shared/lastCard';
import { layoutOf, RISE } from '../../src/cards/hand';
import { cardName, pictureOf, placeHand, sorted } from '../../src/cards/lastCardHand';

const SCREENS = [{ w: 360, h: 640 }, { w: 390, h: 844 }, { w: 844, h: 390 }, { w: 667, h: 375 }, { w: 1440, h: 810 }, { w: 820, h: 1180 }];
const hand = (n: number) => Array.from({ length: n }, (_, i) => (i * 13) % DECK.length);

describe('the own hand on the screen', () => {
  it('the same colours are next to each other, and the wild cards are last', () => {
    const cards = sorted(hand(20));
    const colours = cards.map(card => faceOf(card).colour);
    expect(colours.filter((colour, i) => colour !== colours[i - 1])).toHaveLength(new Set(colours).size);
    const firstWild = cards.findIndex(isWild);
    if (firstWild >= 0) expect(cards.slice(firstWild).every(isWild)).toBe(true);
  });

  it.each(SCREENS)('every card can be reached on $w × $h', view => {
    for (const n of [1, 2, 7, 12, 20, 35]) {
      const { w, h, cards } = placeHand(hand(n), view, 20);
      expect(cards).toHaveLength(n);
      for (const { px, py } of cards) {
        expect(px - w / 2).toBeGreaterThanOrEqual(0);
        expect(px + w / 2).toBeLessThanOrEqual(view.w);
        expect(py + h / 2).toBeLessThanOrEqual(view.h);
        expect(py - h / 2 - h * RISE).toBeGreaterThan(view.h * 0.3);
      }
      // A finger finds the right one
      const row = (py: number) => Math.round(py / (h * 0.4));
      for (const [i, { px, py }] of cards.entries()) {
        const last = cards[i - 1];
        if (last && row(last.py) === row(py)) expect(px - last.px).toBeGreaterThan(n <= 20 ? 22 : 14);
      }
    }
  });

  it('names and pictures', () => {
    const wild = DECK.map((_, i) => i).find(isWild)!;
    expect(cardName(wild)).toMatch(/^Wild/);
    expect(pictureOf(wild, 'jade')).toMatch(/ jade$/);
    expect(cardName(0)).toMatch(/^(Red|Yellow|Green|Purple) \d$/);
    expect(layoutOf({ w: 390, h: 844 })).toBe('tall');
    expect(layoutOf({ w: 844, h: 390 })).toBe('low');
    expect(layoutOf({ w: 1440, h: 810 })).toBe('wide');
  });
});
