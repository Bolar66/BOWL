import { describe, expect, it } from 'vitest';
import { HANDS, hintFor, partOf, type Situation } from '../../src/cards/coach';
import { HAND_KINDS, handName, kindOf, strengthOf } from '../../../shared/poker';

function seeded(seed = 7) {
  let s = seed;
  return () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
}
const cards = (text: string) => text.split(' ').filter(Boolean);
const hint = (own: string, shared: string, rest: Partial<Situation> = {}) =>
  hintFor({ own: cards(own), shared: cards(shared), rivals: [0], pot: 100, toCall: 0, ...rest }, seeded());

describe('the hints of hold’em', () => {
  it('tells what the player has, what could come and how likely it is', () => {
    const flop = hint('Kh Qh', 'Qs 7h 2h', { rivals: [2], pot: 280, toCall: 120 });
    expect(flop).toMatchObject({ name: 'Pair of queens', cards: ['Qh', 'Qs'] });
    expect(flop.next.join('')).toBe('One more heart would make a flush. By the river the chance is 35%.');
    const turn = hint('Kh Qh', 'Qs 7h 2h 9d');
    expect(turn.next.join('')).toBe('One more heart would make a flush. The chance is 20%.');
    expect(hint('9c 8d', '7h 6s Kc').next.join('')).toBe('A ten or a five would make a straight. By the river the chance is 31%.');
    expect(hint('Ah Kd', '9s 7c 2d').next.join('')).toBe('An ace or a king would make a pair. By the river the chance is 24%.');
  });

  it('names the two first cards', () => {
    expect(hint('Kh Qh', '')).toMatchObject({ name: 'King and queen, both hearts', cards: [], next: ['A good start. Three more of the suit would make a ', 'flush', '.'] });
    expect(hint('7c 2d', '').name).toBe('Seven and two');
    expect(hint('8c 8d', '').name).toBe('Pair of eights');
  });

  it('bad cards fold when it costs, and check when it does not', () => {
    expect(hint('7c 2d', '', { rivals: [1, 0, 0], pot: 90, toCall: 50 }).move).toBe('fold');
    expect(hint('7c 2d', 'Ks Qd 9h').move).toBe('check');
  });

  it('a fair price is paid, and a strong hand asks for more', () => {
    const draw = hint('Jh Th', 'Ks 7h 2h', { rivals: [1], pot: 300, toCall: 50 });
    expect(draw.move).toBe('call');
    expect(draw.why).toBe('It costs 50 to win 300. These cards win often enough for that.');
    expect(hint('Ks Kd', 'Kh 7c 2h', { rivals: [1], pot: 300, toCall: 50 }).move).toBe('raise');
    expect(hint('Ks Kd', 'Kh 7c 2h').move).toBe('bet');
  });

  it('says it when nothing can beat the hand', () => {
    const best = hint('Kh Qh', 'Qs 7h 2h 9d Ah', { toCall: 200, pot: 600 });
    expect(best).toMatchObject({ name: 'Flush, ace high', move: 'raise', why: 'Nobody can have a better hand. Ask for more chips.' });
    expect(best.cards).toHaveLength(5);
    expect(best.chance).toBe(1);
  });

  it('knows which part of the hand is going on', () => {
    expect([0, 3, 4, 5].map(n => partOf(n, false))).toEqual(['cards', 'flop', 'turn', 'river']);
    expect(partOf(5, true)).toBe('showdown');
  });

  it('the examples in the list of hands are what they say, from the best to the lowest', () => {
    const strengths = HANDS.map(h => strengthOf(h.cards));
    expect(strengths).toEqual([...strengths].sort((a, b) => b - a));
    expect(handName(strengths[0]!)).toBe('Royal flush');
    expect(HANDS.slice(1).map(h => h.term)).toEqual(HANDS.slice(1).map(h => HAND_KINDS[kindOf(strengthOf(h.cards))]));
  });
});
