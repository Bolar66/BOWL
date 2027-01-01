import { describe, expect, it, vi } from 'vitest';
import type { HoldemPhase, HoldemView, OwnCards } from '../../../shared/holdem';
import { placeOwn } from '../../src/cards/holdemHand';
import { buildHoldem, winningCards } from '../../src/cards/holdemScene';
import { placesFor } from '../../src/cards/places';
import { shownPots } from '../../src/cards/pots';
import { sizesOf } from '../../src/components/holdem/words';

// jsdom cannot draw, and nothing is drawn here
vi.hoisted(() => { (globalThis as { Path2D?: unknown }).Path2D = class {}; });

const SIZES = [{ w: 390, h: 844 }, { w: 320, h: 568 }, { w: 844, h: 390 }, { w: 1440, h: 810 }];
const SEATS = [1, 2, 3, 4, 5, 6];
const HANDS = [['Ah', 'Kd'], ['9s', '5c'], ['2h', 'As'], ['3d', '4s'], ['6c', '7h'], ['Ac', '2d']];
const SHARED = ['Ks', '8c', '4h', 'Jd', 'Qc'];
const all = <T>(value: (i: number) => T) => Object.fromEntries(SEATS.map((id, i) => [id, value(i)]));
const VIEW: HoldemView = {
  seats: SEATS, hand: 3, of: null, level: 1, blinds: { small: 10, big: 20 }, button: 4, small: 5, big: 6, chips: all(() => 800), bets: {}, pots: [{ amount: 1200, for: SEATS }], dealt: SEATS, in: SEATS, shared: SHARED,
  turn: null, raised: {}, said: {}, open: {}, wins: [], out: {}, stacks: {}, scores: all(() => 1000), news: [], helped: [], clock: null,
};
const sceneOf = (phase: HoldemPhase, view: Partial<HoldemView> = {}, size = SIZES[0]!, mine: OwnCards | null = { cards: HANDS[0]!, can: null }) => buildHoldem({
  phase, view: { ...VIEW, ...view }, mine, myId: 1, who: userId => ({ userId, username: `P${userId}` }), taught: [], dock: size.h - 160, free: size.h - 160, crowded: false,
})(placesFor(size.w, size.h), size);

describe('the table of Texas hold’em', () => {
  it('the own cards fit beside the buttons on every screen', () => {
    for (const size of SIZES) {
      const { cards, w } = placeOwn(HANDS[0]!, size, size.h - 160);
      expect(cards).toHaveLength(2);
      expect(cards[0]!.px - w / 2).toBeGreaterThan(0);
      expect(cards[1]!.px + w / 2).toBeLessThan(size.w);
    }
  });

  // One and the same card or stack must never be in two places, or it would jump between them
  it('every card and every stack is on the table once', () => {
    for (const size of SIZES) {
      const scenes = [
        sceneOf('deal', { shared: [], pots: [], bets: { 5: 10, 6: 20 } }, size), sceneOf('bet', { bets: { 2: 100, 3: 100 }, turn: 4 }, size),
        sceneOf('end', { open: { 2: HANDS[1]!, 6: HANDS[5]! }, wins: [{ by: 6, amount: 1200, name: 'Pair of aces' }] }, size),
      ];
      for (const { cards, stacks = [] } of scenes) {
        for (const keys of [cards.map(c => c.key), stacks.map(s => s.key)]) expect(new Set(keys).size).toBe(keys.length);
      }
    }
  });

  it('only the own cards, the shared ones and the opened ones have a face', () => {
    const faces = (scene: ReturnType<typeof sceneOf>) => scene.cards.filter(card => card.face !== null).length;
    expect(faces(sceneOf('bet', { shared: [] }))).toBe(2);
    expect(faces(sceneOf('bet', { shared: SHARED.slice(0, 3) }))).toBe(5);
    expect(faces(sceneOf('show', { open: { 3: HANDS[2]! } }))).toBe(9);
  });

  it('on a phone the bets of those beside the player are told with their names', () => {
    const bets = Object.fromEntries(SEATS.map(id => [id, 20]));
    const told = (size: typeof SIZES[number]) => Object.keys(sceneOf('bet', { bets }, size).labels).filter(key => key.startsWith('bet')).sort();
    expect(told(SIZES[0]!)).toEqual(['bet1', 'bet3', 'bet4', 'bet5']);
    expect(told(SIZES[3]!)).toHaveLength(6);
  });

  it('upright, nobody’s cards or name are on the shared cards', () => {
    for (let count = 2; count <= 6; count++) {
      const seats = SEATS.slice(0, count);
      const { cards, labels } = sceneOf('bet', { seats, in: seats, dealt: seats, small: seats[0]!, big: seats[1]!, button: seats[0]! });
      const shared = cards.filter(({ face }) => face && SHARED.includes(face));
      const backs = cards.filter(({ face }) => face === null);
      expect(shared).toHaveLength(5);
      expect(backs).toHaveLength((count - 1) * 2);
      for (const back of backs) {
        for (const card of shared) {
          const wide = (back.size + card.size) / 2;
          if (!('x' in back.at) || !('x' in card.at)) throw new Error('A card is not on the table');
          expect(Math.abs(back.at.x - card.at.x) > wide * 0.9 || Math.abs(back.at.z - card.at.z) > wide, `${count} players, ${back.key} on ${card.key}`).toBe(true);
        }
      }
      for (const id of seats.slice(1)) expect(labels[`seat${id}`]!.y).toBeGreaterThan(0.9);
    }
  });

  it('knows which cards win', () => {
    expect(winningCards({ wins: [], open: {}, shared: SHARED }).size).toBe(0);
    expect(winningCards({ wins: [{ by: 1, amount: 40, name: null }], open: {}, shared: SHARED }).size).toBe(0);
    const best = winningCards({ wins: [{ by: 1, amount: 40, name: 'Pair of kings' }], open: { 1: HANDS[0]! }, shared: SHARED });
    expect(best.has('Kd') && best.has('Ks')).toBe(true);
  });

  it('shows three pots at most, and loses no chips', () => {
    const pots = [600, 400, 300, 200, 100].map(amount => ({ amount, for: SEATS }));
    const shown = shownPots({ pots });
    expect(shown).toHaveLength(3);
    expect(shown.reduce((sum, pot) => sum + pot, 0)).toBe(1600);
  });

  it('the ready sizes stay inside what is allowed, and the same one is there only once', () => {
    const can = (from: number, most: number, call = 0) => ({ call, raise: { from, most } });
    const game = { ...VIEW, pots: [{ amount: 100, for: SEATS }] };
    expect(sizesOf(game, 1, can(20, 800)).map(s => s.to)).toEqual([20, 50, 100, 800]);
    // A small pot, and few chips
    expect(sizesOf({ ...game, pots: [{ amount: 30, for: SEATS }] }, 1, can(20, 800)).map(s => s.name)).toEqual(['Least', 'Pot', 'All in']);
    expect(sizesOf(game, 1, can(20, 40)).map(s => s.to)).toEqual([20, 40]);
    expect(sizesOf(game, 1, { call: 0, raise: null })).toEqual([]);
  });

  it('the puppets show what the players did and how they feel', () => {
    const news: HoldemView['news'] = [{ n: 4, kind: 'act', by: 2, act: 'fold', to: 0 }, { n: 5, kind: 'act', by: 3, act: 'raise', to: 60 }, { n: 6, kind: 'act', by: 4, act: 'check', to: 0 }];
    const after = sceneOf('bet', { news, in: [1, 3, 4, 5, 6], turn: 5, helped: [6] }).others;
    expect(after.map(({ did }) => did?.gesture)).toEqual(['fold', 'push', 'knock', undefined, undefined]);
    expect(after.map(({ state }) => state)).toEqual(['out', 'in', 'in', 'in', 'in']);
    expect(after[4]!.feels).toBe('asleep');
    // Those who stayed in until the end are sad when somebody else wins
    const end = sceneOf('end', { in: [1, 3, 4], wins: [{ by: 3, amount: 1200, name: 'Pair of aces' }] }).others;
    expect(end.map(({ state }) => state)).toEqual(['out', 'won', 'in', 'out', 'out']);
    expect(end[2]!.feels).toBe('sad');
  });
});
