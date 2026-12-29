import { describe, expect, it } from 'vitest';
import { blindsOf, standingsOf, type HoldemGame } from '../../../shared/holdem';
import { POKER_DECK, strengthOf } from '../../../shared/poker';
import { chooseMove } from '../../src/games/holdem/bots';
import {
  act, collect, dealHand, isRunOut, newGame, openAll, openNext, optionsOf, payPots, potsOf, scoresOf, showHands, stillIn, type Move, type Table,
} from '../../src/games/holdem/table';

// The same chance every time, so that a test never fails by luck
function chances(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * limit);
  };
}
// Player 1 has the button in the first hand, player 2 is on their left
function begin(count: number, { game = 'tournament', chips = {}, hands = {}, shared = '' }: { game?: HoldemGame; chips?: Record<number, number>; hands?: Record<number, string>; shared?: string } = {}) {
  const table = newGame(game, Array.from({ length: count }, (_, i) => i + 1), 0);
  Object.assign(table.chips, chips);
  dealHand(table, chances(1));
  for (const [id, cards] of Object.entries(hands)) table.cards[Number(id)] = cards.split(' ');
  if (shared) table.deck = shared.split(' ');
  return table;
}
const fold: Move = { do: 'fold' };
const call: Move = { do: 'call' };
const to = (amount: number): Move => ({ do: 'raise', to: amount });
function play(table: Table, ...moves: [number, Move][]) {
  for (const [id, move] of moves) { expect(table.turn, `turn of ${id}`).toBe(id); expect(act(table, id, move)).toBe(true); }
}
function finish(table: Table) {
  while (stillIn(table).length > 1 && table.shared.length < 5) openNext(table);
  if (stillIn(table).length > 1) showHands(table);
  payPots(table);
}
const all = (table: Table) => Object.values(table.chips).reduce((a, b) => a + b, 0) + Object.values(table.paid).reduce((a, b) => a + b, 0);

describe('the blinds and the button', () => {
  it('starts from the left of the big blind, and the big blind decides last', () => {
    const table = begin(4);
    expect(table.bets).toEqual({ 1: 0, 2: 10, 3: 20, 4: 0 });
    play(table, [4, call], [1, call], [2, call]);
    expect(optionsOf(table, 3)).toEqual({ call: 0, raise: { from: 40, most: 1000 } });
    play(table, [3, call]);
    expect(table.turn).toBeNull();
    collect(table);
    openNext(table);
    // From the flop on, the first player on the left of the button begins
    expect(table.turn).toBe(2);
    expect(table.shared).toHaveLength(3);
  });

  it('lets the dealer pay the small blind between two players, and act first only before the flop', () => {
    const table = begin(2);
    expect(table.bets).toEqual({ 1: 10, 2: 20 });
    expect(table.dealt).toEqual([2, 1]);
    play(table, [1, call], [2, call]);
    collect(table);
    openNext(table);
    expect(table.turn).toBe(2);
    finish(table);
    dealHand(table, chances(2));
    expect(table.bets).toEqual({ 1: 20, 2: 10 });
    expect(table.turn).toBe(2);
  });

  it('moves the big blind to the next player also when somebody is out (the dead button)', () => {
    const table = begin(5);
    // Player 2 was the small blind and player 3 the big one. Player 3 goes out.
    Object.assign(table, { paid: {}, bets: {}, chips: { 1: 1000, 2: 1000, 3: 0, 4: 1000, 5: 2000 } });
    dealHand(table, chances(2));
    expect([table.seats[table.button], table.seats[table.small], table.seats[table.big]]).toEqual([2, 3, 4]);
    // Nobody pays the small blind
    expect(table.bets).toEqual({ 1: 0, 2: 0, 4: 20, 5: 0 });
    expect(table.turn).toBe(5);
    dealHand(table, chances(3));
    expect([table.seats[table.button], table.seats[table.small], table.seats[table.big]]).toEqual([3, 4, 5]);
    expect(table.turn).toBe(1);
  });

  it('gives nobody the big blind twice when two are left', () => {
    const table = begin(3);
    // The small blind was 2 and the big blind 3
    Object.assign(table, { paid: {}, bets: {}, chips: { 1: 0, 2: 1500, 3: 1500 } });
    dealHand(table, chances(2));
    expect(table.seats[table.big]).toBe(2);
    expect(table.seats[table.button]).toBe(3);
    expect(table.seats[table.small]).toBe(3);
  });

  it('raises the blinds after every five hands of a tournament', () => {
    expect([1, 5, 6, 11, 16].map(hand => blindsOf('tournament', hand).small)).toEqual([10, 10, 20, 30, 50]);
    expect(blindsOf('table', 30)).toEqual({ small: 10, big: 20 });
  });
});

describe('bets', () => {
  it('asks a raise to be at least as big as the last one', () => {
    const table = begin(4);
    expect(optionsOf(table, 4)!.raise).toEqual({ from: 40, most: 1000 });
    expect(act(table, 4, to(30))).toBe(false);
    expect(act(table, 4, to(45))).toBe(false);
    expect(act(table, 4, to(1010))).toBe(false);
    play(table, [4, to(100)]);
    // The raise was 80, so the next one is at least to 180
    expect(optionsOf(table, 1)).toEqual({ call: 100, raise: { from: 180, most: 1000 } });
    expect(act(table, 2, call)).toBe(false);
  });

  it('does not let the players raise again after an all-in that was too small', () => {
    const table = begin(4, { chips: { 1: 150 } });
    play(table, [4, to(100)], [1, to(150)], [2, fold], [3, call]);
    // 50 more is not a full raise of 80
    expect(optionsOf(table, 4)).toEqual({ call: 50, raise: null });
    expect(act(table, 4, to(400))).toBe(false);
  });

  it('opens the bets again when the small raises are together a full one', () => {
    const table = begin(5, { chips: { 1: 150, 2: 200 } });
    play(table, [4, to(100)], [5, call], [1, to(150)], [2, to(200)], [3, fold]);
    expect(optionsOf(table, 4)).toEqual({ call: 100, raise: { from: 280, most: 1000 } });
  });

  it('ends the hand when the others fold, and gives back what nobody called', () => {
    const table = begin(3);
    play(table, [1, to(300)], [2, fold], [3, fold]);
    collect(table);
    expect(table.chips[1]).toBe(980);
    finish(table);
    expect(table.chips).toEqual({ 1: 1030, 2: 990, 3: 980 });
    expect(table.wins).toEqual([{ by: 1, amount: 50, name: null }]);
    expect(table.open).toEqual({});
  });

  it('asks nothing when the others are all in for less', () => {
    // The big blind has only 10 chips, the same as the small blind has paid
    const table = begin(2, { chips: { 2: 10 } });
    expect(table.turn).toBeNull();
    collect(table);
    expect(isRunOut(table)).toBe(true);
  });

  it('asks for the whole blind although the big blind is short, when others can bet', () => {
    const table = begin(3, { chips: { 3: 10 } });
    expect(optionsOf(table, 1)!.call).toBe(20);
    play(table, [1, call], [2, call]);
    collect(table);
    expect(potsOf(table)).toEqual([{ amount: 30, for: [2, 3, 1] }, { amount: 20, for: [2, 1] }]);
  });
});

describe('the pots', () => {
  const SHARED = '2c 7d 9h Jc 3s';

  it('gives a player who is all in only what they could win from each of the others', () => {
    const table = begin(3, { chips: { 1: 1000, 2: 300, 3: 600 }, hands: { 1: 'Qh Qd', 2: 'Ah Ad', 3: 'Kh Kd' }, shared: SHARED });
    play(table, [1, to(1000)], [2, call], [3, call]);
    collect(table);
    expect(table.chips[1]).toBe(400);
    expect(potsOf(table)).toEqual([{ amount: 900, for: [2, 3, 1] }, { amount: 600, for: [3, 1] }]);
    expect(isRunOut(table)).toBe(true);
    openAll(table);
    finish(table);
    expect(table.chips).toEqual({ 1: 400, 2: 900, 3: 600 });
    expect(table.wins.map(w => [w.by, w.name])).toEqual([[2, 'Pair of aces'], [3, 'Pair of kings']]);
  });

  it('shares a pot between equal hands, and gives the odd chip to the first one from the left of the button', () => {
    const table = begin(4, { hands: { 1: 'Ah Kd', 2: '5h 4d', 3: 'As Kc', 4: '5s 6d' }, shared: 'Ad Kh 9c 8d 2s' });
    play(table, [4, fold], [1, to(50)], [2, fold], [3, call]);
    collect(table);
    expect(potsOf(table)[0]!.amount).toBe(110);
    finish(table);
    expect(table.wins).toEqual([{ by: 3, amount: 60, name: 'Two pair, aces and kings' }, { by: 1, amount: 50, name: 'Two pair, aces and kings' }]);
  });

  it('leaves the chips of somebody who folded in the pot', () => {
    const table = begin(3, { hands: { 1: 'Ah Ad', 2: '4c 5c', 3: 'Kh Kd' }, shared: SHARED });
    play(table, [1, to(100)], [2, call], [3, call]);
    collect(table);
    openNext(table);
    play(table, [2, to(200)], [3, fold], [1, call]);
    collect(table);
    expect(potsOf(table)).toEqual([{ amount: 700, for: [2, 1] }]);
    finish(table);
    expect(table.chips).toEqual({ 1: 1400, 2: 700, 3: 900 });
  });
});

describe('showing the hands', () => {
  const river = (table: Table) => { while (table.shared.length < 5) openNext(table); };

  it('begins from the one who bet last, and a beaten hand stays hidden', () => {
    const table = begin(3, { hands: { 1: 'Ah Ad', 2: 'Kh Kd', 3: '4c 5c' }, shared: '2c 7d 9h Jc 3s' });
    play(table, [1, call], [2, call], [3, call]);
    collect(table);
    river(table);
    play(table, [2, call], [3, call], [1, to(100)], [2, call], [3, call]);
    collect(table);
    showHands(table);
    expect(Object.keys(table.open)).toEqual(['1']);
    expect(table.news.filter(n => n.kind === 'show')).toMatchObject([{ by: 1, name: 'Pair of aces' }, { by: 2, name: null }, { by: 3, name: null }]);
  });

  it('begins from the left of the button when nobody bet', () => {
    const table = begin(3, { hands: { 1: 'Ah Ad', 2: 'Kh Kd', 3: '4c 5c' }, shared: '2c 7d 9h Jc 3s' });
    play(table, [1, call], [2, call], [3, call]);
    collect(table);
    river(table);
    showHands(table);
    expect(Object.keys(table.open)).toEqual(['1', '2']);
  });
});

describe('going out', () => {
  it('places the one who had more chips higher when two go out in the same hand', () => {
    const table = begin(3, { chips: { 1: 1000, 2: 300, 3: 600 }, hands: { 1: 'Ah Ad', 2: 'Qh Qd', 3: 'Kh Kd' }, shared: '2c 7d 9h Jc 3s' });
    play(table, [1, to(1000)], [2, call], [3, call]);
    collect(table);
    finish(table);
    expect(table.out).toEqual({ 2: 3, 3: 2 });
    expect(standingsOf(scoresOf(table), table.out).map(s => [s.userId, s.place])).toEqual([[1, 1], [3, 2], [2, 3]]);
  });

  it('gives a new stack in a table game and takes it off the result', () => {
    const table = begin(2, { game: 'table', hands: { 1: 'Ah Ad', 2: 'Kh Kd' }, shared: '2c 7d 9h Jc 3s' });
    play(table, [1, to(1000)], [2, call]);
    collect(table);
    finish(table);
    expect(table.out).toEqual({});
    dealHand(table, chances(3));
    expect(table.stacks).toEqual({ 1: 0, 2: 1 });
    expect(scoresOf(table)[2]! + table.bets[2]!).toBe(-1000);
  });
});

describe('whole games', () => {
  const ids = [-1, -2, -3, -4, -5, -6];
  // The bots play each other. No chip may appear or disappear, and the game may not stop.
  function playGame(seed: number, count: number) {
    const random = chances(seed);
    const table = newGame('tournament', ids.slice(0, count), 0);
    // A quick estimate is enough here: the real one is tested on its own
    const quick = (own: readonly string[], shared: readonly string[], rivals: readonly number[]) => {
      const s = shared.length ? strengthOf([...own, ...shared]) / 16 ** 5 : (own[0]![0] === own[1]![0] ? 1.5 : 0.4);
      return Math.min(0.97, (1 / (rivals.length + 1)) * (0.6 + s) + random(20) / 100);
    };
    while (Object.keys(table.out).length < count - 1) {
      dealHand(table, random);
      expect(table.hand).toBeLessThan(400);
      for (;;) {
        for (let turns = 0; table.turn !== null; turns++) {
          expect(turns).toBeLessThan(120);
          expect(act(table, table.turn, chooseMove(table, table.turn, random, quick))).toBe(true);
          expect(all(table)).toBe(count * 1000);
        }
        collect(table);
        if (stillIn(table).length < 2 || table.shared.length === 5) break;
        openNext(table);
      }
      if (stillIn(table).length > 1) showHands(table);
      payPots(table);
      expect(Object.values(table.chips).reduce((a, b) => a + b, 0)).toBe(count * 1000);
      expect(Object.values(table.chips).every(n => n >= 0 && n % 10 === 0)).toBe(true);
    }
    return table;
  }

  it('keeps every chip in the game from the first hand to the last', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const count = 2 + (seed % 5);
      const table = playGame(seed, count);
      expect(Object.values(table.out).sort()).toHaveLength(count - 1);
    }
  });
});

describe('the bots', () => {
  const at = (own: string, shared: string, chips = 1000) => {
    const table = begin(3, { chips: { 1: chips } });
    // Player 1 is a bot here
    const seats = table.seats.map(id => (id === 1 ? -1 : id));
    const move = <T,>(o: Record<number, T>) => Object.fromEntries(Object.entries(o).map(([id, v]) => [id === '1' ? -1 : id, v])) as Record<number, T>;
    Object.assign(table, { seats, dealt: table.dealt.map(id => (id === 1 ? -1 : id)), turn: -1, chips: move(table.chips), bets: move(table.bets), paid: move(table.paid), raised: move(table.raised) });
    table.cards[-1] = own.split(' ');
    table.shared = shared ? shared.split(' ') : [];
    return table;
  };
  const often = (table: Table, does: Move['do'], times = 40) => Array.from({ length: times }, (_, i) => chooseMove(structuredClone(table), -1, chances(i + 1))).filter(m => m.do === does).length / times;

  it('plays good cards and gives up bad ones when they cost much', () => {
    const strong = at('Ah As', '');
    expect(often(strong, 'fold')).toBe(0);
    const weak = at('7h 2s', '');
    act(weak, -1, to(300));
    Object.assign(weak, { turn: -1, bets: { [-1]: 0, 2: 10, 3: 300 }, price: 300, decided: {}, raised: { [-1]: 0, 2: 0, 3: 1 } });
    expect(often(weak, 'fold')).toBeGreaterThan(0.9);
  });

  it('never gives up a hand that nobody can beat', () => {
    const table = at('Ah Kh', 'Qh Jh Th 2c 3d');
    expect(often(table, 'fold')).toBe(0);
    expect(often(table, 'raise')).toBeGreaterThan(0.5);
  });

  it('does not look at the cards of the others', () => {
    const table = at('9h 9s', '2c 7d Kh');
    const same = structuredClone(table);
    Object.assign(same.cards, { 2: ['Kd', 'Ks'], 3: ['As', 'Ad'] });
    same.deck = POKER_DECK.slice(0, 20);
    for (let seed = 1; seed < 12; seed++) expect(chooseMove(same, -1, chances(seed))).toEqual(chooseMove(table, -1, chances(seed)));
  });
});
