// Last Card: get rid of your cards. A card with the same colour, number or sign as the last one is thrown on the pile in the
// middle, and the first player with an empty hand wins the round. This file has the cards, which of them may be thrown, and
// what the players see of a round. The server has the hands and the turns (backend/src/games/lastCard/table.ts).

export const LAST_CARD_PLAYERS = { min: 2, max: 6 } as const;
export const HAND_SIZE = 7;

export const COLOURS = ['tomato', 'honey', 'jade', 'violet'] as const;
export type Colour = (typeof COLOURS)[number];
export type Sign = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'skip' | 'reverse' | '+2' | 'wild' | '+4';
export interface Face { colour: Colour | null; sign: Sign }

// The deck has 108 cards, and a card is its number in this list. So two cards that look the same are still two cards. In each
// colour there is one 0 and two of the others, and there are four of both wild cards.
const ONCE: Sign[] = ['0'];
const TWICE: Sign[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', '+2'];
export const DECK: readonly Face[] = [
  ...COLOURS.flatMap(colour => [...ONCE, ...TWICE, ...TWICE].map(sign => ({ colour, sign }))),
  ...(['wild', '+4'] as const).flatMap(sign => Array<Face>(4).fill({ colour: null, sign })),
];
// So many cards at most have the same number or sign: two in each colour
export const MOST_ALIKE = 8;
export const faceOf = (card: number): Face => DECK[card]!;
export const isWild = (card: number) => faceOf(card).colour === null;

// May this card be thrown on the top card? A wild card changes the colour to follow, so the colour comes separately. When there
// are stacked cards to take, only a card with the same sign goes on them.
export function fits(card: number, top: number, colour: Colour, stack = 0): boolean {
  const face = faceOf(card);
  const same = face.sign === faceOf(top).sign;
  return stack > 0 ? same : face.colour === null || face.colour === colour || same;
}

// The cards of the player in turn that may be thrown now. After drawing, only the drawn card may be.
export interface Situation { top: number; colour: Colour; stack: number; stacking: boolean; drawn: number | null }
export function throwable(hand: readonly number[], { top, colour, stack, stacking, drawn }: Situation): number[] {
  if (drawn !== null) return [drawn];
  return stack > 0 && !stacking ? [] : hand.filter(card => fits(card, top, colour, stack));
}

// The house rule of throwing several at once: these may go with the first one. The number or the sign is the same, and so many as
// the player wants. The last one is on top, and its colour is followed.
export const goesWith = (first: number, hand: readonly number[]) => hand.filter(card => card !== first && faceOf(card).sign === faceOf(first).sign);

// Can this hand become one card in this turn? Then "Last card!" may be called in advance.
export const mayLeaveOne = (hand: readonly number[], may: readonly number[], together = false) =>
  may.length > 0 && (hand.length === 2 || (together && hand.length > 2 && may.some(card => goesWith(card, hand).length >= hand.length - 2)));

// What a card left in the hand is worth to the winner of the round
export function pointsOf(card: number): number {
  const { colour, sign } = faceOf(card);
  if (colour === null) return 50;
  return /\d/.test(sign) && sign !== '+2' ? Number(sign) : 20;
}
export const pointsIn = (hand: readonly number[]) => hand.reduce((sum, card) => sum + pointsOf(card), 0);

// How long a game is: one round, or rounds until somebody has this many points
export const LAST_CARD_TARGETS = [0, 200, 500];
export interface LastCardSettings {
  target: number;
  // May a +2 be answered with a +2, and a +4 with a +4? The next player who cannot takes them all.
  stacking: boolean;
  // May cards with the same number or sign be thrown at the same time?
  together: boolean;
  // Does a player draw until a card fits, and not only one?
  untilFits: boolean;
}
export type HouseRules = Omit<LastCardSettings, 'target'>;
export const DEFAULT_LAST_CARD: LastCardSettings = { target: 0, stacking: false, together: false, untilFits: false };

// Why somebody had to take cards. turn = nothing was thrown, bluff = a doubted +4 was not allowed, wrong = it was.
export type DrawReason = 'turn' | '+2' | '+4' | 'forgot' | 'bluff' | 'wrong';

// What has happened, for the pictures and sounds. The numbers go up by one, so a device knows which ones it has shown.
export type Happening =
  | { kind: 'open'; card: number }
  | { kind: 'throw'; by: number; card: number; colour: Colour }
  | { kind: 'draw'; by: number; count: number; why: DrawReason }
  | { kind: 'skip'; who: number }
  | { kind: 'reverse' }
  | { kind: 'doubt'; by: number; of: number; right: boolean }
  | { kind: 'said'; by: number }
  | { kind: 'caught'; by: number; who: number };
export type News = Happening & { n: number };

// deal = the cards are being dealt, round = a round has ended and the cards left are counted
export type LastCardPhase = 'lobby' | 'deal' | 'play' | 'round' | 'over';

// The end of a round: the hands are open, and the winner gets the points in them
export interface RoundResult { winner: number; hands: Record<number, number[]>; points: number }

// The order at the end of a game: the most points first. A game of one round has no points to compare, so there it is the
// fewest points left in the hand. The same points give the same place.
export interface Standing { userId: number; place: number; points: number }
export function standingsOf(target: number, scores: Record<number, number>, { winner, hands }: RoundResult): Standing[] {
  const ids = Object.keys(hands).map(Number);
  const points = (id: number) => (target > 0 ? scores[id] ?? 0 : pointsIn(hands[id]!));
  const better = (a: number, b: number) => (target > 0 ? points(b) - points(a) : Number(b === winner) - Number(a === winner) || points(a) - points(b));
  return ids.map(id => ({ userId: id, place: 1 + ids.filter(other => better(other, id) < 0).length, points: points(id) }))
    .sort((a, b) => a.place - b.place);
}

// A round as everybody sees it. Of a hand the others know only the number of the cards.
export interface LastCardView {
  seats: number[];
  cards: Record<number, number>;
  // The last cards in the bowl, the top one last
  bowl: number[];
  colour: Colour | null;
  direction: 1 | -1;
  // Whose turn it is, and the cards they must take or answer
  turn: number | null;
  stack: number;
  // The player whose +4 can be doubted now
  doubted: number | null;
  // Those who have called their last card, and the one who has not and can still be caught
  said: number[];
  forgot: number | null;
  pile: number;
  news: News[];
  round: number;
  scores: Record<number, number>;
  won: Record<number, number>;
  result: RoundResult | null;
  // The players who do not answer: the game plays their cards until they are back
  helped: number[];
  // The time of the present turn or phase, when it has one
  clock: { totalMs: number; remainingMs: number } | null;
}

// What only the player sees: the own cards, the card that was just drawn and may be thrown at once, and whether the player has
// called the last card
export interface OwnCards { hand: number[]; drawn: number | null; said: boolean }
