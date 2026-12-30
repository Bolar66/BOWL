import {
  bestOf, cardsOfHand, HAND, kindOfHand, KIND_NAMES, mayTell, mostSwaps, nameOf, partsOf, playableIn, POINTS, STRAIGHT_FLUSH, suitOf, takerOf, TRICK_POINTS,
  type Happening, type News, type Played, type Round, type Score,
} from '../../../../shared/fiftyTwo';
import { POKER_DECK } from '../../../../shared/poker';
import { shuffle, type Random } from '../shuffle';

// 52: the rules of one deal, which has three rounds. Only data and functions that change it: no clock, no connections and no
// chance of their own, so every rule can be tested on its own.

interface Saying { by: number; text: string; pass: boolean }

export interface Table {
  // The players in the order in which they sit, clockwise, and the place of the dealer
  seats: number[];
  dealer: number;
  deal: number;
  round: Round;
  hands: Record<number, string[]>;
  // A number for each card in a hand, which tells nothing about the card. The devices see from them which cards were changed.
  backs: Record<number, number[]>;
  pack: string[];
  // The cards that each player has chosen to change in this round, and how many of them each player changed
  chosen: Record<number, string[]>;
  // The cards that a player has picked but not decided on yet. A game that was saved before this was added does not have it.
  picked?: Record<number, string[]>;
  swapped: Record<number, number>;
  // All the cards that a player has given away: that player remembers them
  given: Record<number, string[]>;
  // Whose turn it is (a place in the order), and how many have been asked for their hand in this round
  turn: number;
  asked: number;
  // The kinds that have been told aloud in this round
  told: Record<number, number>;
  // What the players still have to tell each other to find the best hand, and what each of them said last
  sayings: Saying[];
  said: Record<number, { text: string; pass: boolean }>;
  // The cards with which the round before was won
  proud: Record<number, string[]>;
  trick: Played[];
  played: Record<number, string[]>;
  // The suits that a player is known not to have
  lacks: Record<number, string[]>;
  // The hands that are open
  open: Record<number, string[]> | null;
  results: Score[];
  news: News[];
}

const NEWS_KEPT = 16;
export function tell(table: Table, happening: Happening) {
  table.news.push({ ...happening, n: (table.news[table.news.length - 1]?.n ?? 0) + 1 });
  if (table.news.length > NEWS_KEPT) table.news.shift();
}

const forAll = <T>(seats: number[], value: () => T) => Object.fromEntries(seats.map(id => [id, value()])) as Record<number, T>;
export const inTurn = (table: Table) => table.seats[table.turn]!;
const after = ({ seats }: Table, place: number) => (place + 1) % seats.length;
// Everybody, beginning on the left of the dealer
export const inOrder = (table: Table) => table.seats.map((_, i) => table.seats[(table.dealer + 1 + i) % table.seats.length]!);
export const mostNow = ({ seats, round }: Table) => mostSwaps(seats.length, round);
export const bestTold = ({ told }: Table) => Math.max(0, ...Object.values(told));

export function dealCards(seats: number[], dealer: number, random: Random, before: Pick<Table, 'deal' | 'news'> = { deal: 0, news: [] }): Table {
  const pack = shuffle(POKER_DECK, random);
  const hands = Object.fromEntries(seats.map(id => [id, pack.splice(-HAND)]));
  return {
    seats, dealer, deal: before.deal + 1, round: 1, hands, backs: forAll(seats, () => Array.from({ length: HAND }, (_, i) => i)), pack, chosen: {}, picked: {}, swapped: {}, given: forAll(seats, () => []), turn: dealer, asked: 0, told: {},
    sayings: [], said: {}, proud: {}, trick: [], played: forAll(seats, () => []), lacks: forAll(seats, () => []), open: null, results: [], news: [...before.news],
  };
}

// ---------- Changing cards ----------
export function nextRound(table: Table) {
  Object.assign(table, { round: table.round + 1, chosen: {}, picked: {}, swapped: {}, told: {}, said: {}, sayings: [], asked: 0 });
}

function maySwap(table: Table, userId: number, cards: readonly string[]): boolean {
  const hand = table.hands[userId];
  return !!hand && !table.chosen[userId] && cards.length <= mostNow(table) && new Set(cards).size === cards.length && cards.every(card => hand.includes(card));
}
// Returns whether the player may change these cards
export function chooseSwap(table: Table, userId: number, cards: readonly string[]): boolean {
  if (!maySwap(table, userId, cards)) return false;
  table.chosen[userId] = [...cards];
  return true;
}
// Remembers what the player has picked so far
export function pickCards(table: Table, userId: number, cards: readonly string[]) {
  if (maySwap(table, userId, cards)) table.picked = { ...table.picked, [userId]: [...cards] };
}
// The time ran out: the cards that were picked are changed. Returns false if there were none.
export function choosePicked(table: Table, userId: number): boolean {
  const cards = table.picked?.[userId] ?? [];
  return cards.length > 0 && chooseSwap(table, userId, cards);
}

// Everybody has decided. The cards are given one player at a time, beginning on the left of the dealer.
export function swapCards(table: Table) {
  for (const id of inOrder(table)) {
    const away = table.chosen[id] ?? [];
    table.hands[id] = [...table.hands[id]!.filter(card => !away.includes(card)), ...away.map(() => table.pack.pop()!)];
    table.given[id]!.push(...away);
    // Always the last ones, so nobody sees where in the hand the changed cards were
    const next = Math.max(...table.backs[id]!) + 1;
    table.backs[id] = [...table.backs[id]!.slice(0, HAND - away.length), ...away.map((_, i) => next + i)];
    table.swapped[id] = away.length;
    tell(table, { kind: 'swap', by: id, count: away.length, broke: away.some(card => table.proud[id]?.includes(card)) });
  }
  table.proud = {};
}

// A straight flush ends the whole game at once
export function straightFlushes(table: Table): Score | null {
  const winners = bestOf(table.hands);
  if (winners.length === 0 || kindOfHand(table.hands[winners[0]!]!) !== STRAIGHT_FLUSH) return null;
  table.open = Object.fromEntries(winners.map(id => [id, table.hands[id]!]));
  return addScore(table, { what: 'straight flush', winners, points: POINTS[STRAIGHT_FLUSH], kind: STRAIGHT_FLUSH, name: nameOf(table.hands[winners[0]!]!) });
}

function addScore(table: Table, score: Omit<Score, 'round'>): Score {
  const full = { ...score, round: table.round };
  table.results.push(full);
  tell(table, { kind: 'score', score: full });
  return full;
}

// ---------- Telling the hands ----------
export function startTelling(table: Table) {
  table.turn = after(table, table.dealer);
}
export const allAsked = (table: Table) => table.asked >= table.seats.length;
export const canTell = (table: Table, userId: number) => !allAsked(table) && inTurn(table) === userId && mayTell(table.hands[userId]!, bestTold(table));

function say(table: Table, saying: Saying) {
  table.said[saying.by] = { text: saying.text, pass: saying.pass };
  tell(table, { kind: 'say', ...saying });
}

// The player in turn tells the kind of the hand, or keeps quiet. Somebody with nothing to tell sounds the same as somebody who
// does not want to.
export function answer(table: Table, userId: number, aloud: boolean): boolean {
  if (allAsked(table) || inTurn(table) !== userId || (aloud && !canTell(table, userId))) return false;
  const kind = kindOfHand(table.hands[userId]!);
  if (aloud) table.told[userId] = kind;
  say(table, aloud ? { by: userId, text: KIND_NAMES[kind]!, pass: false } : { by: userId, text: 'Pass', pass: true });
  table.asked += 1;
  table.turn = after(table, table.turn);
  if (allAsked(table)) table.sayings = compareAloud(table);
  return true;
}

const winnersNow = (table: Table) => bestOf(Object.fromEntries(Object.keys(table.told).map(id => [id, table.hands[Number(id)]!])));

// Several players told the same kind. They tell more in turns, but never more than is needed: first whether a pair is small or
// big, then which pair it is, and then the other cards.
function compareAloud(table: Table): Saying[] {
  const sayings: Saying[] = [];
  let left = inOrder(table).filter(id => table.told[id] === bestTold(table));
  const parts = Object.fromEntries(left.map(id => [id, partsOf(table.hands[id]!)]));
  for (let i = 0; left.length > 1 && i < parts[left[0]!]!.length; i++) {
    let best = -1;
    const bySize = parts[left[0]!]![i]!.word === 'Small' || parts[left[0]!]![i]!.word === 'Big';
    for (const id of left) {
      const { value, word } = parts[id]![i]!;
      const text = bySize || value > best ? word : value === best ? 'Same' : 'Lower';
      sayings.push({ by: id, text, pass: value < best });
      best = Math.max(best, value);
    }
    left = left.filter(id => parts[id]![i]!.value === best);
  }
  return sayings;
}
export function sayNext(table: Table) {
  const next = table.sayings.shift();
  if (next) say(table, next);
}

// The best of the told hands gets the points, and equal hands get them all. Only the kind is known to the others.
export function scoreHands(table: Table): Score {
  const winners = winnersNow(table);
  const kind = winners.length > 0 ? bestTold(table) : null;
  for (const id of winners) table.proud[id] = cardsOfHand(table.hands[id]!);
  return addScore(table, { what: 'hand', winners, points: kind === null ? 0 : POINTS[kind]!, kind, name: null });
}

// ---------- The tricks ----------
export function startTricks(table: Table) {
  table.turn = after(table, table.dealer);
}
export const isFull = (table: Table) => table.trick.length === table.seats.length;
export const playable = (table: Table, userId: number) =>
  (isFull(table) || inTurn(table) !== userId ? [] : playableIn(table.trick, table.hands[userId]!));

export function playCard(table: Table, userId: number, card: string): boolean {
  if (!playable(table, userId).includes(card)) return false;
  const led = table.trick[0]?.card;
  if (led && suitOf(led) !== suitOf(card)) table.lacks[userId]!.push(suitOf(led));
  table.hands[userId] = table.hands[userId]!.filter(c => c !== card);
  table.backs[userId]!.pop();
  table.trick.push({ by: userId, card });
  table.played[userId]!.push(card);
  table.turn = after(table, table.turn);
  tell(table, { kind: 'play', by: userId, card });
  return true;
}

// The one who takes the trick leads the next one. Only the last trick is worth points.
export function takeTrick(table: Table): Score | null {
  const by = takerOf(table.trick);
  const last = table.hands[by]!.length === 0;
  tell(table, { kind: 'take', by, last });
  table.trick = [];
  table.turn = table.seats.indexOf(by);
  return last ? addScore(table, { what: 'trick', winners: [by], points: TRICK_POINTS, kind: null, name: null }) : null;
}

// All the cards have been played, so everybody sees the hands
export function scoreBest(table: Table): Score {
  table.open = table.played;
  const winners = bestOf(table.played);
  const hand = winners.length > 0 ? table.played[winners[0]!]! : null;
  return addScore(table, { what: 'best', winners, points: hand ? POINTS[kindOfHand(hand)]! : 0, kind: hand && kindOfHand(hand), name: hand && nameOf(hand) });
}
