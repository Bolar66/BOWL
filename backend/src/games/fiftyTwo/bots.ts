import { HAND, kindOfHand, playableIn, rankOf, suitOf, takerOf, type Played } from '../../../../shared/fiftyTwo';
import { cardsOfHand, POKER_DECK } from '../../../../shared/poker';
import { shuffle, type Random } from '../shuffle';
import { bestTold, canTell, inTurn, mostNow, type Table } from './table';

// 52: how a bot plays. It knows only what a player in its place would know: the own cards, the ones it has given away, and what
// everybody has seen on the table.

const outOf100 = (random: Random, chance: number) => random(100) < chance;

// A straight that is missing one card: the four cards that are close to each other, if there are any
function fourInRow(hand: readonly string[]): string[] | null {
  const ranks = [...new Set(hand.map(rankOf))].sort((a, b) => a - b);
  for (let i = ranks.length - 4; i >= 0; i--) {
    const four = ranks.slice(i, i + 4);
    // Open at both ends, so eight cards would do
    if (four[3]! - four[0]! === 3 && four[3]! < 12 && four[0]! >= 0) return four.map(rank => hand.find(card => rankOf(card) === rank)!);
  }
  return null;
}

// The cards to change
export function chooseCards(table: Table, me: number, random: Random): string[] {
  const hand = table.hands[me]!;
  const most = mostNow(table);
  const kind = kindOfHand(hand);
  if (most === 0 || (kind >= 4 && kind !== 7)) return [];
  let keep = kind > 0 ? cardsOfHand(hand) : [];
  if (kind <= 1) {
    const flush = ['s', 'h', 'd', 'c'].map(s => hand.filter(card => suitOf(card) === s)).find(cards => cards.length === 4);
    const straight = kind === 0 ? fourInRow(hand) : null;
    if (flush && (kind === 0 || table.round < 3)) keep = flush;
    else if (straight) keep = straight;
    // Before the tricks the high cards are useful too
    else keep = [...keep, ...hand.filter(card => !keep.includes(card) && rankOf(card) >= (table.round === 3 ? 10 : kind === 0 ? 11 : 13))];
  }
  const away = hand.filter(card => !keep.includes(card)).sort((a, b) => rankOf(a) - rankOf(b));
  // Two pairs are sometimes left alone, so that the others think of something better
  if (kind === 2 && outOf100(random, 15)) return [];
  return away.slice(0, most);
}

// The hand is usually told, because only a told hand gets points. Now and then a bot hides a good hand that would hardly win.
export function tellsAloud(table: Table, me: number, random: Random): boolean {
  if (!canTell(table, me)) return false;
  const kind = kindOfHand(table.hands[me]!);
  const weak = kind === 1 && partsAreLow(table.hands[me]!) && bestTold(table) === 1;
  return !outOf100(random, weak ? 25 : 4);
}
const partsAreLow = (hand: readonly string[]) => rankOf(cardsOfHand(hand)[0]!) < 8;

// ---------- The tricks ----------
// How many times the rest of the round is imagined for each card
const IMAGINED = 60;

// A sensible card in an imagined round: takes the trick as cheaply as possible, or gives away the lowest card
function plain(trick: readonly Played[], hand: readonly string[]): string {
  const may = playableIn(trick, hand).sort((a, b) => rankOf(a) - rankOf(b));
  if (trick.length === 0) return may[hand.length > 2 ? may.length - 1 : 0]!;
  const led = suitOf(trick[0]!.card);
  const highest = Math.max(...trick.filter(({ card }) => suitOf(card) === led).map(({ card }) => rankOf(card)));
  return may.find(card => suitOf(card) === led && rankOf(card) > highest) ?? may[0]!;
}

// The unknown cards are dealt to the others in a way that fits what has been seen. Null if this shuffle did not fit.
function imagine(unknown: readonly string[], needs: { id: number; count: number; lacks: string[] }[], random: Random): Record<number, string[]> | null {
  const left = shuffle(unknown, random);
  const hands: Record<number, string[]> = {};
  // The one with the fewest possible cards first
  for (const { id, count, lacks } of [...needs].sort((a, b) => b.lacks.length - a.lacks.length)) {
    const hand: string[] = [];
    for (let i = left.length - 1; i >= 0 && hand.length < count; i--) if (!lacks.includes(suitOf(left[i]!))) hand.push(...left.splice(i, 1));
    if (hand.length < count) return null;
    hands[id] = hand;
  }
  return hands;
}

// Who takes the last trick, when everybody plays sensibly from here
function playOut(seats: readonly number[], hands: Record<number, readonly string[]>, begun: readonly Played[], first: number): number {
  const rest = Object.fromEntries(seats.map(id => [id, [...hands[id]!]])) as Record<number, string[]>;
  let trick = [...begun];
  let turn = first;
  for (;;) {
    while (trick.length < seats.length) {
      const id = seats[turn]!;
      const card = plain(trick, rest[id]!);
      rest[id] = rest[id]!.filter(c => c !== card);
      trick.push({ by: id, card });
      turn = (turn + 1) % seats.length;
    }
    const taker = takerOf(trick);
    if (rest[taker]!.length === 0) return taker;
    turn = seats.indexOf(taker);
    trick = [];
  }
}

// The card with which the bot most often gets the last trick
export function chooseCard(table: Table, random: Random, imagined = IMAGINED): string {
  const { seats, trick, played, lacks, given, hands } = table;
  const me = inTurn(table);
  const hand = hands[me]!;
  const may = playableIn(trick, hand);
  if (may.length === 1) return may[0]!;
  const seen = new Set([...hand, ...given[me]!, ...Object.values(played).flat()]);
  const unknown = POKER_DECK.filter(card => !seen.has(card));
  const needs = seats.filter(id => id !== me).map(id => ({ id, count: HAND - played[id]!.length, lacks: lacks[id]! }));
  const won = new Map(may.map(card => [card, 0]));
  for (let i = 0; i < imagined; i++) {
    const others = imagine(unknown, needs, random);
    if (!others) continue;
    for (const card of may) {
      const taker = playOut(seats, { ...others, [me]: hand.filter(c => c !== card) }, [...trick, { by: me, card }], (table.turn + 1) % seats.length);
      if (taker === me) won.set(card, won.get(card)! + 1);
    }
  }
  // Between equally good cards the lowest one goes
  return may.sort((a, b) => won.get(b)! - won.get(a)! || rankOf(a) - rankOf(b))[0]!;
}
