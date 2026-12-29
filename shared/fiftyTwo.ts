import { cardsOfHand, handName, kindOf, placesOf, RANKS, rankName, rankNames, strengthOf } from './poker';

// 52: two rounds of closed poker and a round of tricks with the same five cards. The first player with 52 points wins. This file
// has the rules that the server and the devices both need, and what the players see of a deal. The server has the hands and
// the turns (backend/src/games/fiftyTwo/table.ts).

export const FIFTY_TWO_PLAYERS = { min: 2, max: 6 } as const;
export const GOAL = 52;
export const HAND = 5;
export const TRICK_POINTS = 5;

export type Round = 1 | 2 | 3;
// How many cards each player may change before each round. One pack has to be enough for everybody: at most 52 cards are used.
const SWAPS: Record<number, readonly [number, number, number]> = { 2: [5, 5, 5], 3: [4, 4, 4], 4: [3, 3, 2], 5: [2, 2, 1], 6: [1, 1, 1] };
export const mostSwaps = (players: number, round: Round) => SWAPS[players]![round - 1]!;

// The points of each kind of a hand, from nothing to a straight flush. The names of the kinds are in poker.ts.
export const POINTS = [0, 1, 2, 3, 4, 5, 6, 8, 52] as const;
export const STRAIGHT_FLUSH = 8;
export const KIND_NAMES = ['Nothing', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'] as const;
export const kindOfHand = (hand: readonly string[]) => kindOf(strengthOf(hand));
export const pointsOf = (hand: readonly string[]) => POINTS[kindOfHand(hand)]!;

// Between two flushes the suit decides first: hearts, diamonds, clubs, spades
const SUIT_ORDER = 'scdh';
const SUIT_WORDS = ['Spades', 'Clubs', 'Diamonds', 'Hearts'];
const FLUSH = 5;

// What decides between hands of the same kind, the most important first. The players tell each other only as much of it as is
// needed, so each part has the word that is said.
export interface Part { value: number; word: string }
export function partsOf(hand: readonly string[]): Part[] {
  const strength = strengthOf(hand);
  const kind = kindOf(strength);
  const places = placesOf(strength);
  const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
  const many = (rank: number): Part => ({ value: rank, word: capital(rankNames(rank)) });
  const high = (rank: number): Part => ({ value: rank, word: `${capital(rankName(RANKS[rank]!))} high` });
  // A pair of nines is still small, and a pair of tens is big
  const size = (rank: number): Part => (rank < RANKS.indexOf('T') ? { value: 0, word: 'Small' } : { value: 1, word: 'Big' });
  switch (kind) {
    case 0: return places.slice(0, 5).map(high);
    case 1: return [size(places[0]!), many(places[0]!), ...places.slice(1, 4).map(high)];
    case 2: return [many(places[0]!), many(places[1]!), high(places[2]!)];
    case 3: return [size(places[0]!), many(places[0]!)];
    case FLUSH: {
      const suit = SUIT_ORDER.indexOf(hand[0]![1]!);
      return [{ value: suit, word: SUIT_WORDS[suit]! }, ...places.slice(0, 5).map(high)];
    }
    case 6: case 7: return [many(places[0]!)];
    default: return [high(places[0]!)];
  }
}

// Which is better? Above zero: the first one. Zero: they are equal, and both get the points.
export function compareHands(a: readonly string[], b: readonly string[]): number {
  const kinds = kindOfHand(a) - kindOfHand(b);
  if (kinds !== 0) return kinds;
  const [mine, theirs] = [partsOf(a), partsOf(b)];
  for (let i = 0; i < mine.length; i++) if (mine[i]!.value !== theirs[i]!.value) return mine[i]!.value - theirs[i]!.value;
  return 0;
}
// The players with the best hand, if it is worth something
export function bestOf(hands: Record<number, readonly string[]>): number[] {
  const ids = Object.keys(hands).map(Number).filter(id => kindOfHand(hands[id]!) > 0);
  return ids.filter(id => ids.every(other => compareHands(hands[id]!, hands[other]!) >= 0));
}
export { cardsOfHand, handName };
// "Pair of kings", and of a flush also its suit
export function nameOf(hand: readonly string[]): string {
  const strength = strengthOf(hand);
  return kindOf(strength) === FLUSH ? `Flush of ${partsOf(hand)[0]!.word.toLowerCase()}` : handName(strength);
}

// ---------- The tricks ----------
export interface Played { by: number; card: string }
export const suitOf = (card: string) => card[1]!;
export const rankOf = (card: string) => RANKS.indexOf(card[0]!);
// The suit of the first card must be followed. Without it any card may be played.
export function playableIn(trick: readonly Played[], hand: readonly string[]): string[] {
  if (trick.length === 0) return [...hand];
  const same = hand.filter(card => suitOf(card) === suitOf(trick[0]!.card));
  return same.length > 0 ? same : [...hand];
}
// The highest card of the suit that was led takes the trick
export function takerOf(trick: readonly Played[]): number {
  const led = trick.filter(({ card }) => suitOf(card) === suitOf(trick[0]!.card));
  return led.reduce((best, play) => (rankOf(play.card) > rankOf(best.card) ? play : best)).by;
}

// ---------- What the players see ----------
// swap = everybody chooses the cards to change, call = the hands are told around the table, score = a round has been decided,
// best = after the tricks the hands are open, and the best one gets points too
export type FiftyTwoPhase = 'lobby' | 'deal' | 'swap' | 'call' | 'trick' | 'score' | 'best' | 'over';

// Who got points, and what for. kind is the kind of the hand, and name tells the whole hand when it is open.
export interface Score { what: 'hand' | 'trick' | 'best' | 'straight flush'; round: Round; winners: number[]; points: number; kind: number | null; name: string | null }

export type Happening =
  // broke = the winner of the round before gave away cards of that hand, and has to say so
  | { kind: 'swap'; by: number; count: number; broke: boolean }
  // pass = has nothing to tell, or does not want to. The others cannot know which.
  | { kind: 'say'; by: number; text: string; pass: boolean }
  | { kind: 'play'; by: number; card: string }
  | { kind: 'take'; by: number; last: boolean }
  | { kind: 'score'; score: Score };
export type News = Happening & { n: number };

export interface FiftyTwoView {
  seats: number[];
  dealer: number;
  // Which deal this is, and which of its three rounds is on
  deal: number;
  round: Round;
  // The backs of the cards in the hands: a number for each card, which changes when the card does. How many are left in the pack
  backs: Record<number, number[]>;
  pack: number;
  // Before a round: who has decided, and after it how many cards each of them changed
  ready: number[];
  swapped: Record<number, number>;
  // What each player said last, and the best kind that has been told so far
  said: Record<number, { text: string; pass: boolean }>;
  told: number;
  turn: number | null;
  // The present trick, and all the cards that each player has played
  trick: Played[];
  played: Record<number, string[]>;
  // The hands that are open
  open: Record<number, string[]> | null;
  news: News[];
  // The points of this deal so far, and all the points
  results: Score[];
  scores: Record<number, number>;
  helped: number[];
  clock: { totalMs: number; remainingMs: number } | null;
}

// What only the player sees: the own cards, and the ones that the player has chosen to change
export interface OwnHand { hand: string[]; swap: string[] | null }

// May the player tell a hand now? A hand that is worse than one already told cannot win.
export const mayTell = (hand: readonly string[], told: number) => kindOfHand(hand) >= Math.max(1, told);

// The order at the end: the most points first, and the same points give the same place. A straight flush wins the whole game,
// also when somebody else just got more points.
export interface Standing { userId: number; place: number; points: number }
export function standingsOf(scores: Record<number, number>, results: readonly Score[]): Standing[] {
  const ids = Object.keys(scores).map(Number);
  const flush = results.find(score => score.what === 'straight flush')?.winners ?? [];
  const value = (id: number) => scores[id]! + (flush.includes(id) ? 10_000 : 0);
  return ids.map(id => ({ userId: id, place: 1 + ids.filter(other => value(other) > value(id)).length, points: scores[id]! })).sort((a, b) => a.place - b.place);
}

// There is nothing to choose: the goal and the limits come from the rules
export type FiftyTwoSettings = Record<string, never>;
