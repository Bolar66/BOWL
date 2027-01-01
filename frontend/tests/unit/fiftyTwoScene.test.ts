import { describe, expect, it, vi } from 'vitest';
import type { FiftyTwoPhase, FiftyTwoView, OwnHand } from '../../../shared/fiftyTwo';
import { cardName, handTop, placeHand, sortHand } from '../../src/cards/fiftyTwoHand';
import { buildFiftyTwo } from '../../src/cards/fiftyTwoScene';
import { placesFor } from '../../src/cards/places';

// jsdom cannot draw, and nothing is drawn here
vi.hoisted(() => { (globalThis as { Path2D?: unknown }).Path2D = class {}; });

const PHONE = { w: 390, h: 844 };
const SEATS = [1, 2, 3, 4, 5, 6];
const HANDS = [['Ah', 'Kd', '9s', '5c', '2h'], ['As', '3d', '4s', '6c', '7h'], ['Ac', '2d', '8s', 'Tc', 'Jh'], ['Ad', '4d', 'Qs', '7c', '3h'], ['Ks', '5d', '3s', '8c', '4h'], ['Kc', '6d', '2s', '9c', '5h']];
const all = <T>(value: (i: number) => T) => Object.fromEntries(SEATS.map((id, i) => [id, value(i)]));
const VIEW: FiftyTwoView = {
  seats: SEATS, dealer: 3, deal: 2, round: 3, backs: all(() => [0, 1, 2, 3, 7]), pack: 16, ready: [], swapped: {}, said: {}, told: 0, turn: null, trick: [], played: all(() => []), open: null, news: [], results: [],
  scores: all(() => 0), helped: [], clock: null,
};
const sceneOf = (phase: FiftyTwoPhase, view: Partial<FiftyTwoView>, mine: OwnHand | null, size = PHONE) => buildFiftyTwo({
  phase, view: { ...VIEW, ...view }, mine, myId: 1, who: userId => ({ userId, username: `P${userId}` }), up: null, only: false, bottom: 0,
})(placesFor(size.w, size.h), size);

describe('the table of 52', () => {
  it('sorts the hand and names the cards', () => {
    expect(sortHand(['2h', 'Ts', 'Ah', 'Td', '9c'])).toEqual(['Ah', 'Ts', 'Td', '9c', '2h']);
    expect(['Ah', 'Td', '2c'].map(cardName)).toEqual(['Ace of hearts', 'Ten of diamonds', 'Two of clubs']);
  });

  it('five cards fit on every screen, and the table stays still when they are played', () => {
    for (const size of [PHONE, { w: 320, h: 568 }, { w: 844, h: 390 }, { w: 1440, h: 810 }]) {
      const { cards, w } = placeHand(HANDS[0]!, size);
      expect(cards[0]!.px - w / 2).toBeGreaterThan(0);
      expect(cards[4]!.px + w / 2).toBeLessThan(size.w);
      expect(placeHand(['Ah'], size).top).toBe(handTop(size));
    }
  });

  // One and the same card must never be in two places, or it would jump between them
  it('every card is on the table once in every phase', () => {
    const [mine, ...others] = HANDS;
    const played = all(i => HANDS[i]!.slice(0, 2));
    const scenes = [
      sceneOf('call', {}, { hand: mine!, swap: null }),
      sceneOf('trick', { played, backs: all(() => [0, 1, 2]), trick: SEATS.map((by, i) => ({ by, card: HANDS[i]![1]! })) }, { hand: mine!.slice(2), swap: null }),
      sceneOf('best', { played: all(i => HANDS[i]!), backs: all(() => []), open: all(i => HANDS[i]!), results: [{ what: 'best', round: 3, winners: [2], points: 1, kind: 1, name: 'Pair of aces' }] }, { hand: [], swap: null }),
    ];
    for (const { cards } of scenes) {
      const keys = cards.map(card => card.key);
      expect(new Set(keys).size).toBe(keys.length);
      // In front of the players, without the pack and the bowl
      expect(keys.filter(key => /^2/.test(key))).toHaveLength(30);
    }
    // The last scene shows the hands of everybody
    for (const hand of others) for (const card of hand) expect(scenes[2]!.cards.find(c => c.key === `2${card}`)?.up).toBe(true);
    expect(scenes[2]!.others.find(o => o.who.userId === 2)?.state).toBe('won');
  });

  it('a hidden hand is told only with its back', () => {
    const { cards } = sceneOf('call', {}, { hand: HANDS[0]!, swap: null });
    expect(cards.filter(card => card.face !== null)).toHaveLength(5);
  });

  it('the cards that are changed fly into the bowl, and the ones of an old deal into the pack', () => {
    const away = sceneOf('call', { news: [{ n: 1, kind: 'swap', by: 2, count: 1, broke: false }] }, null);
    const deal = sceneOf('deal', {}, null);
    expect(away.quiet).toBe(false);
    expect(deal.quiet).toBe(false);
    expect(deal.to).toMatchObject({ x: deal.from.x, z: deal.from.z });
    expect(away.to.x).toBeLessThan(0);
    // During the tricks nothing flies away
    expect(sceneOf('trick', { news: [{ n: 2, kind: 'play', by: 2, card: '3d' }] }, null).quiet).toBe(true);
  });

  it('the puppets show what the players did, and all but the winner are sad in the end', () => {
    const news: FiftyTwoView['news'] = [{ n: 1, kind: 'say', by: 2, pass: true }, { n: 2, kind: 'play', by: 3, card: '3d' }] as never;
    expect(sceneOf('trick', { news }, null).others.map(({ did }) => did?.gesture)).toEqual(['knock', 'throw', undefined, undefined, undefined]);
    expect(sceneOf('over', { results: [{ winners: [2] }] as never }, null).others.filter(({ feels, state }) => state !== 'won' && feels === 'sad')).toHaveLength(4);
  });
});
