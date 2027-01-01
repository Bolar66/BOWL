import { describe, expect, it } from 'vitest';
import type { LastCardPhase, LastCardView, News } from '../../../shared/lastCard';
import { buildLastCard, moodOf } from '../../src/cards/lastCardScene';
import { placesFor } from '../../src/cards/places';
import { stampOf } from '../../src/components/lastCard/words';

const SIZES = [{ w: 390, h: 844 }, { w: 320, h: 568 }, { w: 844, h: 390 }, { w: 1440, h: 810 }];
const SEATS = [1, 2, 3, 4, 5, 6];
// Cards by their number in the deck: 0-24 are red, 25-49 yellow, 50-74 green
const HAND = [3, 28, 53];
const VIEW: LastCardView = {
  seats: SEATS, cards: Object.fromEntries(SEATS.map(id => [id, 3])), bowl: [1, 2, 26, 27, 51, 52], colour: 'jade', direction: 1, turn: 2, stack: 0, doubted: null, said: [], forgot: null, pile: 60,
  news: [{ n: 8, kind: 'throw', by: 1, card: 51, colour: 'jade' }, { n: 9, kind: 'throw', by: 6, card: 52, colour: 'jade' }], round: 1, scores: {}, won: {}, result: null, helped: [], clock: null,
};
const tableOf = (phase: LastCardPhase, view: Partial<LastCardView>, bottom = 0) => ({
  phase, view: { ...VIEW, ...view }, mine: { hand: HAND, drawn: null, said: false }, myId: 1, who: (userId: number) => ({ userId, username: `P${userId}` }), may: null, left: 1, bottom,
});
const sceneOf = (phase: LastCardPhase, view: Partial<LastCardView> = {}, size = SIZES[0]!) => buildLastCard(tableOf(phase, view))(placesFor(size.w, size.h), size);

describe('the table of Last Card', () => {
  it('every card is on the table once', () => {
    const hands = Object.fromEntries(SEATS.map((id, i) => [id, i === 0 ? HAND : [60 + i, 80 + i]]));
    for (const size of SIZES) {
      for (const { cards } of [sceneOf('deal', { bowl: [1], news: [{ n: 1, kind: 'open', card: 1 }] }, size), sceneOf('play', {}, size), sceneOf('round', { turn: null, result: { winner: 2, hands, points: 40 } }, size)]) {
        expect(new Set(cards.map(card => card.key)).size).toBe(cards.length);
      }
    }
  });

  it('the last card is the highest, the biggest and the only bright one', () => {
    for (const size of SIZES) {
      const thrown = sceneOf('play', {}, size).cards.filter(card => VIEW.bowl.some(c => card.key === `c${c}`));
      const last = thrown.find(card => card.key === 'c52')!;
      expect(thrown.length).toBeGreaterThan(2);
      for (const card of thrown) {
        if (card === last) continue;
        expect('y' in card.at && 'y' in last.at && card.at.y < last.at.y).toBe(true);
        expect(card.size).toBeLessThan(last.size);
        expect(card.look).toBe('under');
      }
      expect(last.look).toBe('lit');
    }
  });

  it('cards that are thrown at once land one after another, the top one last', () => {
    const news: News[] = [{ n: 8, kind: 'throw', by: 6, card: 27, colour: 'honey' }, ...[51, 52, 53].map((card, i): News => ({ n: 9 + i, kind: 'throw', by: 1, card, colour: 'jade' })), { n: 12, kind: 'skip', who: 2 }];
    const waits = sceneOf('play', { bowl: [27, 51, 52, 53], news }).cards.filter(c => ['c51', 'c52', 'c53'].includes(c.key) && !('px' in c.at)).map(c => c.wait ?? 0);
    expect(waits).toEqual([...waits].sort((a, b) => a - b));
    expect(new Set(waits).size).toBe(3);
  });

  it('there is a place for the colour, the direction and the stamp of every player', () => {
    for (const size of SIZES) {
      const { labels } = sceneOf('play', {}, size);
      for (const key of ['colour', 'way', 'pile', ...SEATS.slice(1).map(id => `stamp${id}`)]) expect(labels[key], key).toBeTruthy();
    }
  });

  it('the arrows are lit by every new change of the direction', () => {
    const turn: News = { n: 10, kind: 'reverse' };
    expect(moodOf(tableOf('play', {})).turns).toBe(0);
    expect(moodOf(tableOf('play', { news: [...VIEW.news, turn] })).turns).toBe(10);
    expect(moodOf(tableOf('play', { news: [turn, { ...turn, n: 14 }] })).turns).toBe(14);
  });
});

describe('the stamp on a player', () => {
  it('is for a lost turn and for the cards that must be taken', () => {
    expect(stampOf({ n: 1, kind: 'skip', who: 3 })).toEqual({ n: 1, who: 3, cards: 0 });
    expect(stampOf({ n: 2, kind: 'draw', by: 4, count: 6, why: 'wrong' })).toEqual({ n: 2, who: 4, cards: 6 });
  });
  it('is not for an ordinary draw', () => {
    expect(stampOf({ n: 3, kind: 'draw', by: 4, count: 1, why: 'turn' })).toBeNull();
    expect(stampOf({ n: 4, kind: 'reverse' })).toBeNull();
  });

  it('the puppets show what the players did, the latest one', () => {
    const news: News[] = [{ n: 7, kind: 'draw', by: 3, count: 1, why: 'turn' }, { n: 8, kind: 'throw', by: 2, card: 51, colour: 'jade' }, { n: 9, kind: 'draw', by: 2, count: 1, why: 'turn' }];
    const { others } = sceneOf('play', { news });
    expect(others.map(({ did }) => did)).toEqual([{ key: '9', gesture: 'take' }, { key: '7', gesture: 'take' }, null, null, null]);
  });
});
