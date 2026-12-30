import {
  DECK, faceOf, fits, goesWith, HAND_SIZE, isWild, mayLeaveOne, pointsIn, throwable,
  type Colour, type DrawReason, type Happening, type HouseRules, type News, type RoundResult,
} from '../../../../shared/lastCard';
import { shuffle, type Random } from '../shuffle';

// Last Card: the rules of one round. Only data and functions that change it: no clock, no connections and no chance of their
// own, so every rule can be tested on its own.

export interface Table {
  // The players in the order in which they sit, and whose turn it is (a place in the order)
  seats: number[];
  // Who began the round
  first: number;
  turn: number;
  direction: 1 | -1;
  hands: Record<number, number[]>;
  // The next card is the last one of the pile, and the top card is the last one in the bowl
  pile: number[];
  bowl: number[];
  // The colour to follow
  colour: Colour;
  // The cards that the player in turn must take or answer
  stack: number;
  // The +4 that the player in turn may doubt, and whether it was allowed
  doubt: { of: number; honest: boolean } | null;
  // The card that the player in turn has just drawn and may throw
  drawn: number | null;
  said: number[];
  forgot: number | null;
  // The rules of the house. A game that was saved before the last two were added does not have them.
  stacking: boolean;
  together?: boolean;
  untilFits?: boolean;
  news: News[];
  result: RoundResult | null;
}

const last = <T>(list: readonly T[]): T | undefined => list[list.length - 1];

// Eight cards may be thrown at once, and each of them may skip somebody
const NEWS_KEPT = 20;
function tell(table: Table, happening: Happening) {
  table.news.push({ ...happening, n: (last(table.news)?.n ?? 0) + 1 });
  if (table.news.length > NEWS_KEPT) table.news.shift();
}

const topOf = (table: Table) => last(table.bowl)!;
export const inTurn = (table: Table) => table.seats[table.turn]!;
const placeAfter = (table: Table, steps = 1) => {
  const { seats, turn, direction } = table;
  return (((turn + direction * steps) % seats.length) + seats.length) % seats.length;
};

// Takes this many cards from the pile, or fewer if one of them is what was looked for. When it runs out, the cards in the bowl are shuffled into a new one, except the top card.
function take(table: Table, userId: number, count: number, why: DrawReason, random: Random, found: (card: number) => boolean = () => false): number[] {
  const taken: number[] = [];
  while (taken.length < count) {
    if (table.pile.length === 0) {
      table.pile = shuffle(table.bowl.slice(0, -1), random);
      table.bowl = table.bowl.slice(-1);
    }
    const card = table.pile.pop();
    // All the cards are in the hands
    if (card === undefined) break;
    taken.push(card);
    if (found(card)) break;
  }
  table.hands[userId]!.push(...taken);
  table.said = table.said.filter(id => id !== userId);
  if (taken.length > 0) tell(table, { kind: 'draw', by: userId, count: taken.length, why });
  return taken;
}

function passTurn(table: Table, steps = 1) {
  // Calling the last card in advance does not count, if the card was not thrown after all
  table.said = table.said.filter(id => table.hands[id]!.length === 1);
  table.turn = placeAfter(table, steps);
  table.drawn = null;
}

// Skips so many players. When all the others are skipped, the turn comes back.
function skip(table: Table, cards: number) {
  const count = Math.min(cards, table.seats.length - 1);
  for (let i = 1; i <= count; i++) tell(table, { kind: 'skip', who: table.seats[placeAfter(table, i)]! });
  passTurn(table, count + 1);
}

// The player in turn takes the cards that are waiting, and loses the turn
function takeStack(table: Table, random: Random) {
  const why = faceOf(topOf(table)).sign === '+2' ? '+2' : '+4';
  take(table, inTurn(table), table.stack, why, random);
  Object.assign(table, { stack: 0, doubt: null });
  passTurn(table);
}

const canAnswer = (table: Table) =>
  table.stacking && table.hands[inTurn(table)]!.some(card => fits(card, topOf(table), table.colour, table.stack));

// What the top card does to the player in turn, who has not done anything yet
function takeIfNothingToDecide(table: Table, random: Random) {
  if (table.stack > 0 && !table.doubt && !canAnswer(table)) takeStack(table, random);
}

// A new round. first is the place of the player who begins, and the news go on from those of the last round.
export function deal(seats: number[], first: number, { stacking, together, untilFits }: HouseRules, random: Random, news: News[] = []): Table {
  const pile = shuffle(DECK.map((_, card) => card), random);
  const hands = Object.fromEntries(seats.map(id => [id, pile.splice(-HAND_SIZE)]));
  // A round does not begin with a wild card: it goes back somewhere in the pile
  while (isWild(last(pile)!)) pile.splice(random(pile.length), 0, pile.pop()!);
  const card = pile.pop()!;
  const table: Table = {
    seats, first, turn: first, direction: 1, hands, pile, bowl: [card], colour: faceOf(card).colour!, stack: 0, doubt: null, drawn: null,
    said: [], forgot: null, stacking, together, untilFits, news: [...news], result: null,
  };
  tell(table, { kind: 'open', card });
  return table;
}

// The first card does the same as if somebody had thrown it to the first player
export function openRound(table: Table, random: Random) {
  const { sign } = faceOf(topOf(table));
  if (sign === 'skip') {
    tell(table, { kind: 'skip', who: inTurn(table) });
    passTurn(table);
  } else if (sign === 'reverse') {
    table.direction = -1;
    tell(table, { kind: 'reverse' });
    // The dealer, who sits before the first player, begins
    passTurn(table);
  } else if (sign === '+2') {
    table.stack = 2;
    takeIfNothingToDecide(table, random);
  }
}

// The cards that the player may throw now
export function playable(table: Table, userId: number): number[] {
  if (table.result || inTurn(table) !== userId) return [];
  return throwable(table.hands[userId]!, { ...table, top: topOf(table) });
}

// Each of these returns whether the move was allowed. A move that is not changes nothing.

// more = the cards that are thrown on the first one at the same time
export function throwCard(table: Table, userId: number, card: number, chosen: Colour | null, random: Random, more: readonly number[] = []): boolean {
  if (!playable(table, userId).includes(card)) return false;
  if (more.length > 0) {
    const alike = goesWith(card, table.hands[userId]!);
    if (!table.together || new Set(more).size < more.length || !more.every(c => alike.includes(c))) return false;
  }
  const thrown = [card, ...more];
  const { sign } = faceOf(card);
  const colour = faceOf(last(thrown)!).colour ?? chosen;
  if (!colour) return false;
  const hand = table.hands[userId]!.filter(c => !thrown.includes(c));
  const first = table.stack === 0;
  const honest = !hand.some(c => faceOf(c).colour === table.colour);

  table.hands[userId] = hand;
  table.bowl.push(...thrown);
  Object.assign(table, { forgot: null, drawn: null, doubt: null, colour });
  for (const c of thrown) tell(table, { kind: 'throw', by: userId, card: c, colour: faceOf(c).colour ?? colour });
  if (hand.length === 1) {
    if (table.said.includes(userId)) tell(table, { kind: 'said', by: userId });
    else table.forgot = userId;
  }

  if (sign === '+2') table.stack += 2 * thrown.length;
  if (sign === '+4') table.stack += 4 * thrown.length;
  if (hand.length === 0) { endRound(table, userId, random); return true; }

  // The direction turned twice is the same as before
  if (sign === 'reverse' && thrown.length % 2 === 1) {
    table.direction = table.direction === 1 ? -1 : 1;
    tell(table, { kind: 'reverse' });
  }
  // With two players a turned direction gives the turn back at once
  if (sign === 'skip') skip(table, thrown.length);
  else if (sign === 'reverse' && table.seats.length === 2) skip(table, 1);
  else passTurn(table);
  // An answer to a +4 is always allowed, so there is nothing to doubt in it
  if (sign === '+4' && first) table.doubt = { of: userId, honest };
  takeIfNothingToDecide(table, random);
  return true;
}

export function drawCard(table: Table, userId: number, random: Random): boolean {
  if (table.result || inTurn(table) !== userId || table.drawn !== null) return false;
  table.forgot = null;
  if (table.stack > 0) { takeStack(table, random); return true; }
  const found = (card: number) => fits(card, topOf(table), table.colour);
  const card = last(take(table, userId, table.untilFits ? DECK.length : 1, 'turn', random, found));
  if (card !== undefined && found(card)) table.drawn = card;
  else passTurn(table);
  return true;
}

// The drawn card is not thrown
export function keepCard(table: Table, userId: number): boolean {
  if (table.result || inTurn(table) !== userId || table.drawn === null) return false;
  passTurn(table);
  return true;
}

// Was the +4 a bluff? If it was, the bluffer takes the four and the doubter has the turn. If not, the doubter takes six. If
// several +4 were thrown at once, all of their cards are taken.
export function doubtCard(table: Table, userId: number, random: Random): boolean {
  if (table.result || !table.doubt || inTurn(table) !== userId) return false;
  const { doubt: { of, honest }, stack } = table;
  tell(table, { kind: 'doubt', by: userId, of, right: !honest });
  Object.assign(table, { forgot: null, doubt: null, stack: 0 });
  if (honest) {
    take(table, userId, stack + 2, 'wrong', random);
    passTurn(table);
  } else take(table, of, stack, 'bluff', random);
  return true;
}

// "Last card!" is called when the second to last card is thrown, or right after it
export function callLastCard(table: Table, userId: number): boolean {
  if (table.result || table.said.includes(userId)) return false;
  if (table.forgot === userId) {
    table.forgot = null;
    table.said.push(userId);
    tell(table, { kind: 'said', by: userId });
    return true;
  }
  if (!mayLeaveOne(table.hands[userId] ?? [], playable(table, userId), table.together)) return false;
  table.said.push(userId);
  return true;
}

export function catchForgetter(table: Table, userId: number, random: Random): boolean {
  const who = table.forgot;
  if (table.result || who === null || who === userId || !table.seats.includes(userId)) return false;
  table.forgot = null;
  tell(table, { kind: 'caught', by: userId, who });
  take(table, who, 2, 'forgot', random);
  return true;
}

// The last card is in the bowl. If it gives cards, the next player still takes them, and they are counted.
function endRound(table: Table, winner: number, random: Random) {
  if (table.stack > 0) {
    passTurn(table);
    takeStack(table, random);
  }
  const { hands } = table;
  table.result = { winner, hands, points: pointsIn(Object.values(hands).flat()) };
}
