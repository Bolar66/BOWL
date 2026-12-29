import { describe, expect, it } from 'vitest';
import {
  cardsOfHand, chanceToWin, drawsOf, handName, HAND_KINDS, isUnbeatable, kindOf, POKER_DECK, strengthOf,
} from '../../../shared/poker';

const hand = (text: string) => text.split(' ');
const kind = (text: string) => HAND_KINDS[kindOf(strengthOf(hand(text)))];
// The same numbers every time
function seeded(seed = 7) {
  let s = seed;
  return () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
}

describe('the best five cards', () => {
  it.each([
    ['As Ks Qs Js Ts 2h 3d', 'straight flush', 'Royal flush'],
    ['5h 4h 3h 2h Ah Kd Kc', 'straight flush', 'Straight flush, five high'],
    ['Qs Qh Qd Qc 4h 4d 4c', 'four of a kind', 'Four queens'],
    ['Ks Kh Kd 7c 7h Ah 2s', 'full house', 'Full house, kings and sevens'],
    ['Ks Kh Kd 7c 7h 7s 2s', 'full house', 'Full house, kings and sevens'],
    ['Ah Jh 8h 6h 2h Kh Ks', 'flush', 'Flush, ace high'],
    ['9c 8h 7s 6d 5h 5c 5d', 'straight', 'Straight, nine high'],
    ['Ah 2c 3d 4s 5h 9c Kd', 'straight', 'Straight, five high'],
    ['6s 6h 6c Kd 3s 2h 9c', 'three of a kind', 'Three sixes'],
    ['As Ac 9h 9d 5c 5d Kh', 'two pair', 'Two pair, aces and nines'],
    ['Qh Qs Kd 7c 2d 9h 4s', 'pair', 'Pair of queens'],
    ['Ac Jd 8s 5h 3c 9d 2h', 'high card', 'Ace high'],
  ])('%s is a %s', (cards, expected, name) => {
    expect(kind(cards)).toBe(expected);
    expect(handName(strengthOf(hand(cards)))).toBe(name);
  });

  it('a better kind always wins, and the ranks decide between two of the same', () => {
    const order = [
      'Ac Kd Js 5h 3c', '2h 2s 3d 4c 5d', '2h 2s 3d 4c 6d', 'Ah As 3d 4c 5d', '3h 3s 2d 2c 4d', 'Ah As 2d 2c 3d', 'Ah As 2d 2c 4d',
      '2h 2s 2d 3c 4d', 'Ah 2c 3d 4s 5h', '2c 3d 4s 5h 6c', '7h 5h 4h 3h 2h', '2h 2s 2d 3c 3d', '2h 2s 2d 2c 3d', 'Ah 2h 3h 4h 5h', '9s 8s 7s 6s 5s',
    ].map(cards => strengthOf(hand(cards)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });

  it('the suit does not matter, and neither does a sixth or seventh card', () => {
    expect(strengthOf(hand('Ah Ks Qd Jc 9h 3s 2d'))).toBe(strengthOf(hand('Ad Kc Qh Js 9s 4d 3c')));
    // Both play the shared straight
    expect(strengthOf(hand('2c 2d 9c 8h 7s 6d 5h'))).toBe(strengthOf(hand('Ac Kd 9c 8h 7s 6d 5h')));
  });

  it('tells which cards make the hand', () => {
    expect(cardsOfHand(hand('Kh Qh Qs 7h 2h'))).toEqual(['Qh', 'Qs']);
    expect(cardsOfHand(hand('Kh Qh Qs 7h 2h 9d Ah')).sort()).toEqual(['2h', '7h', 'Ah', 'Kh', 'Qh']);
    expect(cardsOfHand(hand('Ac Qd Qs 7h 2h 9d Ah')).sort()).toEqual(['Ac', 'Ah', 'Qd', 'Qs']);
    expect(cardsOfHand(hand('Kh Jh 8s 7h 2h'))).toEqual(['Kh']);
  });
});

describe('the chances', () => {
  it('the deck has 52 different cards', () => expect(new Set(POKER_DECK).size).toBe(52));

  // The known chances against one hand of any cards
  it.each([['As Ah', 0.852], ['Kh Qh', 0.634], ['7c 2d', 0.346]])('%s wins %d of the time', (own, expected) => {
    expect(chanceToWin(hand(own), [], [0], seeded(), 6000)).toBeCloseTo(expected, 1);
  });

  it('is smaller with more rivals, and against those who have bet', () => {
    const chance = (rivals: number[]) => chanceToWin(hand('Kh Qh'), hand('Qs 7h 3c'), rivals, seeded(), 3000);
    expect(chance([0, 0, 0])).toBeLessThan(chance([0]) - 0.1);
    expect(chance([2])).toBeLessThan(chance([0]) - 0.05);
  });

  it('a shared straight is split between all', () => {
    expect(chanceToWin(hand('2c 2d'), hand('Ac Kd Qh Js Th'), [0, 0], seeded(), 300)).toBeCloseTo(1 / 3, 5);
  });

  it('knows a hand that nothing can beat', () => {
    expect(isUnbeatable(hand('Kh Qh'), hand('Qs 7h 2h 9d Ah'))).toBe(true);
    expect(isUnbeatable(hand('Jh Th'), hand('Qs 7h 2h 9d Ah'))).toBe(false);
    expect(isUnbeatable(hand('Kh Qh'), hand('Qs 7h 2h 9d'))).toBe(false);
  });

  it('counts what one more card could make', () => {
    const flop = drawsOf(hand('Kh Qh'), hand('Qs 7h 2h'));
    expect(flop[0]).toMatchObject({ kind: 'flush' });
    expect(flop[0]!.cards).toHaveLength(9);
    expect(flop[0]!.chance).toBeCloseTo(0.35, 2);
    expect(drawsOf(hand('Kh Qh'), hand('Qs 7h 2h 9d'))[0]!.chance).toBeCloseTo(9 / 46, 5);
    const straight = drawsOf(hand('9c 8d'), hand('7h 6s Kc'))[0]!;
    expect([straight.kind, straight.cards.map(c => c[0]).sort().join('')]).toEqual(['straight', '55556666'.replace(/6/g, 'T')]);
    expect(drawsOf(hand('Kh Qh'), [])).toEqual([]);
    expect(drawsOf(hand('Kh Qh'), hand('Qs 7h 2h 9d Ah'))).toEqual([]);
  });

  it('a card that helps everybody in the same way is not counted', () => {
    // A second nine pairs the shared cards for all
    const draws = drawsOf(hand('Ah Kd'), hand('9s 7c 2d'));
    expect(draws).toHaveLength(1);
    expect(draws[0]!.kind).toBe('pair');
    expect([...new Set(draws[0]!.cards.map(c => c[0]))].sort()).toEqual(['A', 'K']);
  });
});
