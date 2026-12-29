import { describe, expect, it } from 'vitest';
import {
  bestOf, compareHands, GOAL, HAND, KIND_NAMES, mostSwaps, nameOf, partsOf, playableIn, POINTS, pointsOf, standingsOf, takerOf, type Round, type Score,
} from '../../../shared/fiftyTwo';
import { POKER_DECK } from '../../../shared/poker';
import { chooseCard, chooseCards, tellsAloud } from '../../src/games/fiftyTwo/bots';
import type { Random } from '../../src/games/shuffle';
import {
  allAsked, answer, canTell, chooseSwap, dealCards, inTurn, isFull, nextRound, playable, playCard, sayNext, scoreBest, scoreHands, startTelling, startTricks, straightFlushes,
  swapCards, takeTrick, type Table,
} from '../../src/games/fiftyTwo/table';

// The same cards every time
function seeded(seed = 7): Random {
  let s = seed;
  return limit => { s = (s * 48271) % 2147483647; return s % limit; };
}
const cards = (text: string) => text.split(' ');

// Players 1, 2, 3… have these cards. Player 1 sits on the left of the dealer, who is the last one.
function tableWith(...hands: string[]): Table {
  const seats = hands.map((_, i) => i + 1);
  const table = dealCards(seats, seats.length - 1, seeded());
  hands.forEach((hand, i) => { table.hands[i + 1] = cards(hand); });
  table.pack = POKER_DECK.filter(card => !hands.some(hand => hand.includes(card)));
  return table;
}
// Everybody tells the hand if it is possible, except these. Returns what was said and who got the points.
function tellAll(table: Table, ...silent: number[]) {
  startTelling(table);
  while (!allAsked(table)) { const id = inTurn(table); answer(table, id, !silent.includes(id) && canTell(table, id)); }
  while (table.sayings.length > 0) sayNext(table);
  const { winners, points } = scoreHands(table);
  return { said: table.news.flatMap(item => (item.kind === 'say' ? [`${item.by} ${item.text}`] : [])), winners, points };
}

const PAIR_9 = '9h 9s Kd 4c 2h';
const PAIR_T = 'Th Ts 8d 4h 2c';

describe('the hands of 52', () => {
  it.each([
    ['Ah Kd 9s 5c 2h', 'Nothing', 0], [PAIR_9, 'Pair', 1], ['9h 9s Kd Kc 2h', 'Two pair', 2], ['9h 9s 9d Kc 2h', 'Three of a kind', 3],
    ['5h 6s 7d 8c 9h', 'Straight', 4], ['2h 6h 7h Jh Kh', 'Flush', 5], ['9h 9s 9d Kc Kh', 'Full house', 6], ['9h 9s 9d 9c Kh', 'Four of a kind', 8],
    ['5h 6h 7h 8h 9h', 'Straight flush', 52],
  ])('%s is %s, worth %i', (hand, kind, points) => {
    expect(pointsOf(cards(hand))).toBe(points);
    expect(KIND_NAMES[POINTS.indexOf(points as 0)]).toBe(kind);
  });

  // The first one is better
  it.each([
    ['a big pair', PAIR_T, PAIR_9],
    ['the same pair, by the best other card', '9h 9s Kd 4c 2h', '9d 9c Qd Jc Th'],
    ['the same pair, by the last card', '9h 9s Kd 4c 3h', '9d 9c Kh 4d 2s'],
    ['two pairs, by the bigger one', 'Kh Ks 3d 3c 2h', 'Qh Qs Jd Jc Ah'],
    ['two pairs, by the smaller one', 'Kh Ks 4d 4c 2h', 'Kd Kc 3d 3c Ah'],
    ['two pairs, by the fifth card', 'Kh Ks 4d 4c 5h', 'Kd Kc 4h 4s 3h'],
    ['three of a kind', 'Th Ts Td 3c 2h', '9h 9s 9d Ac Kh'],
    ['a straight, by its last card', '6s 7d 8c 9h Th', '5h 6h 7s 8d 9c'],
    ['a straight where the ace is low', '2s 3d 4c 5h 6h', 'Ah 2h 3s 4d 5c'],
    ['a flush of hearts over diamonds, whatever the cards', '2h 3h 4h 5h 7h', 'Ad Kd Qd Jd 9d'],
    ['a flush of diamonds over clubs', '2d 3d 4d 5d 7d', 'Ac Kc Qc Jc 9c'],
    ['a flush of clubs over spades', '2c 3c 4c 5c 7c', 'As Ks Qs Js 9s'],
    ['the same suit, by the highest card', '2h 3h 4h 5h Ah', '6h 8h 9h Jh Kh'],
    ['a full house, by the three', 'Th Ts Td 2c 2h', '9h 9s 9d Ac Ah'],
    ['a flush over a straight', '2s 3s 4s 5s 7s', 'Th Js Qd Kc Ah'],
  ])('%s decides', (_, better, worse) => {
    expect(compareHands(cards(better), cards(worse))).toBeGreaterThan(0);
    expect(compareHands(cards(worse), cards(better))).toBeLessThan(0);
    expect(bestOf({ 1: cards(worse), 2: cards(better) })).toEqual([2]);
  });

  it('hands that are equal in every way are both the best', () => {
    expect(bestOf({ 1: cards('9h 9s Kd 4c 2h'), 2: cards('9d 9c Kh 4d 2s'), 3: cards('8h 8s Ad Kc Qh') })).toEqual([1, 2]);
  });
  it('nobody is the best without a pair', () => {
    expect(bestOf({ 1: cards('Ah Kd 9s 5c 2h'), 2: cards('Qh Jd 9c 5d 3h') })).toEqual([]);
  });
  it('a hand has a name, and a flush tells its suit', () => {
    expect(nameOf(cards(PAIR_9))).toBe('Pair of nines');
    expect(nameOf(cards('2d 3d 4d 5d 7d'))).toBe('Flush of diamonds');
    expect(partsOf(cards('2d 3d 4d 5d 7d')).map(p => p.word).slice(0, 2)).toEqual(['Diamonds', 'Seven high']);
  });
});

describe('changing cards', () => {
  it('one pack is always enough', () => {
    for (let players = 2; players <= 6; players++) {
      const rounds = ([1, 2, 3] as Round[]).map(round => mostSwaps(players, round));
      expect(players * (HAND + rounds.reduce((a, b) => a + b))).toBeLessThanOrEqual(52);
      expect(Math.min(...rounds)).toBeGreaterThan(0);
    }
  });

  it('only the own cards may be changed, not too many, and only once', () => {
    const table = tableWith('Ah Kd 9s 5c 2h', PAIR_T, '3c 3d 7c 8h Qs', '4s 5h 6c Jd Kc');
    expect(chooseSwap(table, 1, ['Th'])).toBe(false);
    expect(chooseSwap(table, 1, ['Kd', 'Kd'])).toBe(false);
    expect(chooseSwap(table, 1, ['Kd', '9s', '5c', '2h'])).toBe(false);
    expect(chooseSwap(table, 9, [])).toBe(false);
    expect(chooseSwap(table, 1, ['9s', '5c', '2h'])).toBe(true);
    expect(chooseSwap(table, 1, [])).toBe(false);
  });

  it('everybody gets as many new cards, and the others see how many', () => {
    const table = tableWith('Ah Kd 9s 5c 2h', PAIR_T);
    chooseSwap(table, 1, ['9s', '5c', '2h']);
    swapCards(table);
    expect(table.hands[1]).toHaveLength(5);
    expect(table.hands[1]!.slice(0, 2)).toEqual(['Ah', 'Kd']);
    expect(table.hands[2]).toEqual(cards(PAIR_T));
    expect(table.swapped).toEqual({ 1: 3, 2: 0 });
    expect(table.given[1]).toEqual(['9s', '5c', '2h']);
    expect(new Set([...table.pack, ...table.hands[1]!, ...table.hands[2]!, ...table.given[1]!]).size).toBe(52);
  });

  it('the winner of the round before says so when breaking that hand, and nobody else does', () => {
    const broke = (away: Record<number, string[]>) => {
      const table = tableWith(PAIR_9, PAIR_T, '3c 3d 7c 8h Qs');
      tellAll(table);
      nextRound(table);
      for (const [id, gone] of Object.entries(away)) chooseSwap(table, Number(id), gone);
      swapCards(table);
      return table.news.flatMap(item => (item.kind === 'swap' && item.broke ? [item.by] : []));
    };
    expect(broke({ 1: ['9h'], 2: ['8d', '4h'], 3: ['3c', '3d'] })).toEqual([]);
    expect(broke({ 2: ['8d', 'Ts'] })).toEqual([2]);
  });

  it('a straight flush ends the game at once, and the hand is opened', () => {
    const table = tableWith('5h 6h 7h 8h 9h', PAIR_T);
    expect(straightFlushes(table)).toMatchObject({ what: 'straight flush', winners: [1], points: 52 });
    expect(table.open).toEqual({ 1: cards('5h 6h 7h 8h 9h') });
    expect(straightFlushes(tableWith('5h 6h 7h 8h Kh', PAIR_T))).toBeNull();
    expect(straightFlushes(tableWith('5h 6h 7h 8h 9h', '5s 6s 7s 8s 9s', '6d 7d 8d 9d Td'))!.winners).toEqual([3]);
  });
});

describe('telling the hands', () => {
  it('the best kind wins, and a worse hand cannot be told', () => {
    const table = tableWith('9h 9s Kd Kc 2h', PAIR_T, '3c 3d 3h 8h Qs');
    startTelling(table);
    expect(answer(table, 2, true)).toBe(false);
    expect(answer(table, 1, true)).toBe(true);
    // A pair is worse than two pairs
    expect(answer(table, 2, true)).toBe(false);
    expect(answer(table, 2, false)).toBe(true);
    expect(answer(table, 3, true)).toBe(true);
    expect(scoreHands(table)).toMatchObject({ winners: [3], points: 3, kind: 3, name: null });
  });

  it('between pairs only the sizes are told when that is enough', () => {
    expect(tellAll(tableWith(PAIR_9, 'Ah Kc 7s 5c 3h', PAIR_T))).toEqual({ said: ['1 Pair', '2 Pass', '3 Pair', '1 Small', '3 Big'], winners: [3], points: 1 });
  });
  it('two big pairs tell which they are, and the lower one does not', () => {
    expect(tellAll(tableWith('Kh Ks 9d 4c 2h', PAIR_T, 'Ah Ad 7c 8h Qs'))).toEqual({
      said: ['1 Pair', '2 Pair', '3 Pair', '1 Big', '2 Big', '3 Big', '1 Kings', '2 Lower', '3 Aces'], winners: [3], points: 1,
    });
  });
  it('the same pair is decided by the other cards, one at a time', () => {
    expect(tellAll(tableWith('9h 9s Kd 4c 2h', '9d 9c Kh 5d 3s')).said.slice(2)).toEqual(['1 Small', '2 Small', '1 Nines', '2 Same', '1 King high', '2 Same', '1 Four high', '2 Five high']);
  });
  it('equal hands both get the points', () => {
    expect(tellAll(tableWith('9h 9s Kd 4c 2h', '9d 9c Kh 4d 2s'))).toMatchObject({ winners: [1, 2], points: 1 });
  });
  it('flushes tell their suits', () => {
    expect(tellAll(tableWith('Ad Kd Qd Jd 9d', '2h 3h 4h 5h 7h'))).toEqual({ said: ['1 Flush', '2 Flush', '1 Diamonds', '2 Hearts'], winners: [2], points: 5 });
  });

  it('a silent player gets nothing, and sounds the same as somebody with nothing', () => {
    const table = tableWith(PAIR_9, 'Ah Kc 7s 5c 3h', PAIR_T);
    const { said, winners } = tellAll(table, 3);
    expect(said).toEqual(['1 Pair', '2 Pass', '3 Pass']);
    expect(winners).toEqual([1]);
    expect(table.said[2]).toEqual(table.said[3]);
  });
  it('nobody gets points when nobody tells anything', () => {
    expect(tellAll(tableWith(PAIR_9, PAIR_T), 1, 2)).toMatchObject({ winners: [], points: 0 });
  });
});

describe('the tricks', () => {
  it('the suit must be followed if possible, and its highest card takes the trick', () => {
    const trick = [{ by: 1, card: '9h' }];
    expect(playableIn(trick, cards('Ah 2h Ks'))).toEqual(['Ah', '2h']);
    expect(playableIn(trick, cards('As 2c Ks'))).toEqual(['As', '2c', 'Ks']);
    expect(playableIn([], cards('As 2c'))).toEqual(['As', '2c']);
    expect(takerOf([...trick, { by: 2, card: 'As' }, { by: 3, card: 'Th' }])).toBe(3);
  });

  it('the left of the dealer begins, the taker leads, and only the last trick gives points', () => {
    const table = tableWith('2h 3h 4h 5s Ac', '6h 7h 8h 9s 2c');
    startTricks(table);
    const play = (card: string) => { expect(playCard(table, inTurn(table), card)).toBe(true); };
    expect(inTurn(table)).toBe(1);
    expect(playCard(table, 2, '6h')).toBe(false);
    play('2h');
    expect(playCard(table, 2, '9s')).toBe(false);
    play('6h');
    expect(isFull(table)).toBe(true);
    expect(playable(table, inTurn(table))).toEqual([]);
    expect(takeTrick(table)).toBeNull();
    expect(inTurn(table)).toBe(2);
    for (const card of ['7h', '3h']) play(card);
    takeTrick(table);
    for (const card of ['8h', '4h']) play(card);
    takeTrick(table);
    for (const card of ['9s', '5s']) play(card);
    takeTrick(table);
    for (const card of ['2c', 'Ac']) play(card);
    expect(takeTrick(table)).toMatchObject({ what: 'trick', winners: [1], points: 5 });
    // The hands are open now, and the best one gets points too: a straight, where the ace is low
    expect(scoreBest(table)).toMatchObject({ what: 'best', winners: [1], points: 4, name: 'Straight, five high' });
    expect(table.open![1]).toEqual(['2h', '3h', '4h', '5s', 'Ac']);
  });
});

describe('the end of a game', () => {
  const flush = { what: 'straight flush', round: 1, winners: [2], points: 52, kind: 8, name: '' } as Score;
  it('the most points win, and equal points share a place', () => {
    expect(standingsOf({ 1: 53, 2: 40, 3: 55, 4: 40 }, []).map(s => [s.userId, s.place])).toEqual([[3, 1], [1, 2], [2, 3], [4, 3]]);
    expect(standingsOf({ 1: 53, 2: 53 }, []).map(s => s.place)).toEqual([1, 1]);
  });
  it('a straight flush wins also over somebody with more points', () => {
    expect(standingsOf({ 1: 55, 2: 52 }, [flush]).map(s => s.userId)).toEqual([2, 1]);
  });
});

describe('the bots of 52', () => {
  it('keep what they have, and draw to a flush or a straight', () => {
    const away = (hand: string, round: Round = 1) => {
      const table = tableWith(hand, PAIR_T);
      table.round = round;
      return chooseCards(table, 1, () => 99).sort();
    };
    expect(away('9h 9s 7d 4c 2h')).toEqual(['2h', '4c', '7d']);
    expect(away('9h 9s 9d Kc Kh')).toEqual([]);
    expect(away('9h 9s Kd Kc 2h')).toEqual(['2h']);
    expect(away('2h 6h 7h Jh Ks')).toEqual(['Ks']);
    expect(away('5h 6s 7d 8c Kh')).toEqual(['Kh']);
    expect(away('9h 9s 9d 9c Kh')).toEqual(['Kh']);
  });

  it('do not look at the cards of the others', () => {
    // The same bot with the same public information, but the others have different cards
    const decide = (other: string) => {
      const table = tableWith('Ah 7h 4c 9d 3s', other);
      startTricks(table);
      return [chooseCard(table, seeded(5)), chooseCards(table, 1, seeded(5)), tellsAloud(table, 1, seeded(5))];
    };
    expect(decide('Kh Qh Jh Th 9h')).toEqual(decide('2c 2d 5s 6s 8s'));
  });

  it('get the last trick more often than somebody who plays at random', () => {
    const random = seeded(11);
    let won = 0;
    for (let game = 0; game < 240; game++) {
      const table = dealCards([1, 2, 3], game % 3, random);
      table.round = 3;
      startTricks(table);
      while (!table.results.length) {
        const id = inTurn(table);
        const may = playable(table, id);
        playCard(table, id, id === 1 ? chooseCard(table, random, 25) : may[random(may.length)]!);
        if (isFull(table)) takeTrick(table);
      }
      if (table.results[0]!.winners[0] === 1) won += 1;
    }
    // One of three would be 80
    expect(won).toBeGreaterThan(105);
  });
});

describe('whole games', () => {
  it.each([2, 3, 4, 5, 6])('%i bots play to 52 points, and no card is lost', players => {
    const random = seeded(players * 31);
    const seats = Array.from({ length: players }, (_, i) => -1 - i);
    const scores: Record<number, number> = Object.fromEntries(seats.map(id => [id, 0]));
    const add = ({ winners, points }: Score) => { for (const id of winners) scores[id]! += points; };
    let table = dealCards(seats, 0, random);
    for (;;) {
      let flush: Score | null = null;
      for (const round of [1, 2, 3]) {
        expect(table.round).toBe(round);
        for (const id of seats) expect(chooseSwap(table, id, chooseCards(table, id, random))).toBe(true);
        swapCards(table);
        const all = [...table.pack, ...Object.values(table.hands).flat(), ...Object.values(table.given).flat()];
        expect(new Set(all).size).toBe(52);
        expect(all).toHaveLength(52);
        flush = straightFlushes(table);
        if (flush) break;
        if (round < 3) {
          startTelling(table);
          while (!allAsked(table)) expect(answer(table, inTurn(table), tellsAloud(table, inTurn(table), random))).toBe(true);
          while (table.sayings.length > 0) sayNext(table);
          add(scoreHands(table));
          nextRound(table);
        }
      }
      if (flush) { add(flush); break; }
      startTricks(table);
      for (let score: Score | null = null; !score;) {
        expect(playCard(table, inTurn(table), chooseCard(table, random, 6))).toBe(true);
        if (isFull(table)) { score = takeTrick(table); if (score) add(score); }
      }
      add(scoreBest(table));
      if (Object.values(scores).some(points => points >= GOAL)) break;
      expect(table.deal).toBeLessThan(60);
      table = dealCards(seats, (table.dealer + 1) % players, random, table);
    }
    expect(Math.max(...Object.values(scores))).toBeGreaterThanOrEqual(GOAL);
  });
});
