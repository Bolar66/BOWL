// Poker: which five cards are the best, what they are called, and how likely they are to win. Used by the server to find the
// winner, by the bots, and by the hints of a player who is learning. A card is 'Kh' or 'Ts': the rank and the suit.

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';
export const POKER_DECK: readonly string[] = [...SUITS].flatMap(suit => [...RANKS].map(rank => rank + suit));

export const HAND_KINDS = [
  'high card', 'pair', 'two pair', 'three of a kind', 'straight', 'flush', 'full house', 'four of a kind', 'straight flush',
] as const;
export type HandKind = (typeof HAND_KINDS)[number];

const rankOf = (card: string) => RANKS.indexOf(card[0]!);
const suitOf = (card: string) => SUITS.indexOf(card[1]!);

// The highest card of a straight, or -1. The bits of the mask are the ranks. An ace is also below the two.
function straightIn(mask: number): number {
  const bits = (mask << 1) | ((mask >> 12) & 1);
  for (let top = 13; top >= 4; top--) if (((bits >> (top - 4)) & 31) === 31) return top - 1;
  return -1;
}

// How good the best five of these cards are. The better hand has the bigger number, and equal hands have the same number. The
// first digit (in base 16) is the kind, and the others are the ranks that decide between two hands of the same kind.
export function strengthOf(cards: readonly string[]): number {
  const counts = Array<number>(13).fill(0);
  const suited = [0, 0, 0, 0];
  const masks = [0, 0, 0, 0];
  let mask = 0;
  for (const card of cards) {
    const rank = rankOf(card);
    const suit = suitOf(card);
    counts[rank]! += 1;
    suited[suit]! += 1;
    masks[suit]! |= 1 << rank;
    mask |= 1 << rank;
  }
  const score = (kind: number, ranks: number[]) => [0, 1, 2, 3, 4].reduce((sum, i) => sum * 16 + (ranks[i] ?? 0), kind);
  const highest = (bits: number, count: number, without: number[] = []) => {
    const list: number[] = [];
    for (let rank = 12; rank >= 0 && list.length < count; rank--) if ((bits >> rank) & 1 && !without.includes(rank)) list.push(rank);
    return list;
  };
  const flush = suited.findIndex(n => n >= 5);
  if (flush >= 0) {
    const top = straightIn(masks[flush]!);
    if (top >= 0) return score(8, [top]);
  }
  const having = (n: number) => { const list: number[] = []; for (let r = 12; r >= 0; r--) if (counts[r] === n) list.push(r); return list; };
  const [four] = having(4);
  if (four !== undefined) return score(7, [four, ...highest(mask, 1, [four])]);
  const threes = having(3);
  const pairs = having(2);
  if (threes.length > 0 && (threes.length > 1 || pairs.length > 0)) return score(6, [threes[0]!, Math.max(threes[1] ?? -1, pairs[0] ?? -1)]);
  if (flush >= 0) return score(5, highest(masks[flush]!, 5));
  const top = straightIn(mask);
  if (top >= 0) return score(4, [top]);
  if (threes.length > 0) return score(3, [threes[0]!, ...highest(mask, 2, threes)]);
  if (pairs.length > 1) return score(2, [pairs[0]!, pairs[1]!, ...highest(mask, 1, pairs.slice(0, 2))]);
  if (pairs.length > 0) return score(1, [pairs[0]!, ...highest(mask, 3, pairs)]);
  return score(0, highest(mask, 5));
}
export const kindOf = (strength: number) => Math.floor(strength / 16 ** 5);
const rankIn = (strength: number, place: number) => Math.floor(strength / 16 ** (4 - place)) % 16;
// The ranks that decide between two hands of the same kind, the most important first
export const placesOf = (strength: number) => [0, 1, 2, 3, 4].map(place => rankIn(strength, place));

// ---------- Names ----------
const ONE = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
export const rankName = (rank: string) => ONE[RANKS.indexOf(rank)]!;
export const rankNames = (rank: number) => (ONE[rank] === 'six' ? 'sixes' : `${ONE[rank]}s`);
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);

export function handName(strength: number): string {
  const [first, second] = [rankIn(strength, 0), rankIn(strength, 1)];
  switch (HAND_KINDS[kindOf(strength)]) {
    case 'straight flush': return first === 12 ? 'Royal flush' : `Straight flush, ${ONE[first]} high`;
    case 'four of a kind': return `Four ${rankNames(first)}`;
    case 'full house': return `Full house, ${rankNames(first)} and ${rankNames(second)}`;
    case 'flush': return `Flush, ${ONE[first]} high`;
    case 'straight': return `Straight, ${ONE[first]} high`;
    case 'three of a kind': return `Three ${rankNames(first)}`;
    case 'two pair': return `Two pair, ${rankNames(first)} and ${rankNames(second)}`;
    case 'pair': return `Pair of ${rankNames(first)}`;
    default: return `${capital(ONE[first]!)} high`;
  }
}

// The cards that the name is about: the two of a pair, but all five of a flush
export function cardsOfHand(cards: readonly string[]): string[] {
  const strength = strengthOf(cards);
  const kind = kindOf(strength);
  const [first, second] = [rankIn(strength, 0), rankIn(strength, 1)];
  if (kind <= 3 || kind === 7) return cards.filter(card => rankOf(card) === first || (kind === 2 && rankOf(card) === second)).slice(0, kind === 0 ? 1 : 4);
  // Five cards that are as good as all of them together
  const search = (from: number, chosen: string[]): string[] | null => {
    if (chosen.length === 5) return strengthOf(chosen) === strength ? chosen : null;
    for (let i = from; i < cards.length; i++) {
      const found = search(i + 1, [...chosen, cards[i]!]);
      if (found) return found;
    }
    return null;
  };
  return search(0, []) ?? [];
}

// ---------- Chances ----------
// How good two cards are before anything has been opened
export function startStrength([a, b]: readonly string[]): number {
  const [high, low] = [rankOf(a!), rankOf(b!)].sort((x, y) => y - x) as [number, number];
  if (high === low) return 30 + high * 2;
  const gap = high - low;
  return high * 1.6 + low + (suitOf(a!) === suitOf(b!) ? 3 : 0) + (gap <= 2 ? 3 - gap : 0);
}

// The share of the pot that these cards win on average, from 0 to 1, when the rest of the cards are dealt many times over.
// Nobody's cards are known, but somebody who has bet has probably something: rivals has how many times each of them did, and
// they get the best of so many more hands.
export function chanceToWin(own: readonly string[], board: readonly string[], rivals: readonly number[], random: () => number = Math.random, rounds = 1200): number {
  const known = new Set([...own, ...board]);
  const deck = POKER_DECK.filter(card => !known.has(card));
  let won = 0;
  for (let round = 0; round < rounds; round++) {
    let dealt = 0;
    const next = () => {
      const i = dealt + Math.floor(random() * (deck.length - dealt));
      [deck[dealt], deck[i]] = [deck[i]!, deck[dealt]!];
      return deck[dealt++]!;
    };
    const hands = rivals.map(bets => {
      let best: string[] = [];
      let most = -1;
      for (let k = 0; k <= Math.min(2, bets); k++) {
        const hand = [next(), next()];
        const good = board.length ? strengthOf([...hand, ...board]) : startStrength(hand);
        if (good > most) [best, most] = [hand, good];
      }
      return best;
    });
    const all = [...board];
    while (all.length < 5) all.push(next());
    const mine = strengthOf([...own, ...all]);
    let equal = 1;
    let beaten = false;
    for (const hand of hands) {
      const theirs = strengthOf([...hand, ...all]);
      if (theirs > mine) { beaten = true; break; }
      if (theirs === mine) equal += 1;
    }
    if (!beaten) won += 1 / equal;
  }
  return won / rounds;
}

// All shared cards are open: is there no hand at all that beats this one?
export function isUnbeatable(own: readonly string[], board: readonly string[]): boolean {
  if (board.length < 5) return false;
  const known = new Set([...own, ...board]);
  const deck = POKER_DECK.filter(card => !known.has(card));
  const mine = strengthOf([...own, ...board]);
  return deck.every((a, i) => deck.slice(i + 1).every(b => strengthOf([a, b, ...board]) <= mine));
}

export interface Draw {
  kind: HandKind;
  // The cards that would make it, and how likely one of them comes before the last bets
  cards: string[];
  chance: number;
}

// What one more shared card could make of these, the most useful first. A card that helps everybody in the same way, such as
// a pair among the shared cards, is not counted.
export function drawsOf(own: readonly string[], board: readonly string[]): Draw[] {
  if (board.length < 3 || board.length > 4) return [];
  const known = new Set([...own, ...board]);
  const left = POKER_DECK.filter(card => !known.has(card));
  const now = kindOf(strengthOf([...own, ...board]));
  const shared = kindOf(strengthOf(board));
  const found = new Map<number, string[]>();
  for (const card of left) {
    const kind = kindOf(strengthOf([...own, ...board, card]));
    const everybody = kindOf(strengthOf([...board, card]));
    if (kind <= now || everybody >= kind || (everybody > shared && kind <= 3)) continue;
    found.set(kind, [...(found.get(kind) ?? []), card]);
  }
  const [n, more] = [left.length, 5 - board.length];
  const value = ([kind, cards]: [number, string[]]) => cards.length * (kind >= 4 ? 3 : 1);
  return [...found].sort((a, b) => value(b) - value(a)).map(([kind, cards]) => {
    const miss = more === 1 ? (n - cards.length) / n : ((n - cards.length) * (n - 1 - cards.length)) / (n * (n - 1));
    return { kind: HAND_KINDS[kind]!, cards, chance: 1 - miss };
  });
}
