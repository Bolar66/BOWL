// Texas hold'em: the rules that the server and the device both need, and what is told to the players. The chips are only for
// play. The hands of poker are in poker.ts, and the course of a hand is in backend/src/games/holdem/table.ts.

export const HOLDEM_PLAYERS = { min: 2, max: 6 };
export const STACK = 1000;
// The smallest chip. Every bet is a multiple of it.
export const CHIP = 10;

// tournament = the blinds rise, and the last one with chips wins. table = the blinds stay the same for so many hands. Whoever
// loses all the chips gets a new stack, which is taken off the result.
export const HOLDEM_GAMES = ['tournament', 'table'] as const;
export type HoldemGame = (typeof HOLDEM_GAMES)[number];
export const TABLE_HANDS = [10, 20, 30];
export interface HoldemSettings { game: HoldemGame; hands: number }
export const DEFAULT_HOLDEM: HoldemSettings = { game: 'tournament', hands: TABLE_HANDS[0]! };

export interface Blinds { small: number; big: number }
export const HANDS_PER_LEVEL = 5;
const LEVELS = [10, 20, 30, 50, 80, 120, 200, 300, 500, 800, 1200, 2000];
export const levelOf = (game: HoldemGame, hand: number) => (game === 'table' ? 1 : Math.min(LEVELS.length, 1 + Math.floor((hand - 1) / HANDS_PER_LEVEL)));
export function blindsOf(game: HoldemGame, hand: number): Blinds {
  const small = LEVELS[levelOf(game, hand) - 1]!;
  return { small, big: small * 2 };
}

// ---------- What the players see ----------
// deal = the cards are dealt, bet = somebody decides, board = the bets go to the pot and shared cards are opened,
// show = the hands are opened, end = the pot has been won
export type HoldemPhase = 'lobby' | 'deal' | 'bet' | 'board' | 'show' | 'end' | 'over';

export type Act = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all in';
// What a player did last, and how much they have in front of them after it
export interface Said { act: Act; to: number }

export interface Pot { amount: number; for: number[] }
// Somebody got chips from the pots. name tells the hand, if it was opened.
export interface Win { by: number; amount: number; name: string | null }

export type Happening =
  | { kind: 'blinds'; small: number | null; big: number }
  | ({ kind: 'act'; by: number } & Said)
  | { kind: 'cards'; cards: string[] }
  // Nobody called the last part of a bet, so it comes back
  | { kind: 'back'; to: number; amount: number }
  // name is null when the player lost and kept the cards hidden
  | { kind: 'show'; by: number; name: string | null }
  | { kind: 'win'; win: Win }
  | { kind: 'out'; by: number; place: number }
  | { kind: 'stack'; by: number };
export type News = Happening & { n: number };

export interface HoldemView {
  seats: number[];
  // Which hand this is, and how many there will be. Null in a tournament.
  hand: number;
  of: number | null;
  level: number;
  blinds: Blinds;
  // The dealer button may be in front of somebody who is out, and then nobody pays the small blind either
  button: number;
  small: number | null;
  big: number;
  chips: Record<number, number>;
  // In front of the players, and already in the middle
  bets: Record<number, number>;
  pots: Pot[];
  // Who got cards, and who has not given up
  dealt: number[];
  in: number[];
  shared: string[];
  turn: number | null;
  // How many times each player has bet or raised in this hand
  raised: Record<number, number>;
  said: Record<number, Said>;
  // The hands that are open
  open: Record<number, string[]>;
  wins: Win[];
  // Out of the tournament, and their places
  out: Record<number, number>;
  // The new stacks that each player has got in a table game
  stacks: Record<number, number>;
  // What the order is decided by: the chips, without the ones that were given
  scores: Record<number, number>;
  news: News[];
  helped: number[];
  clock: { totalMs: number; remainingMs: number } | null;
}

// What the player may do. call is what it costs to stay in, and 0 is a check. A bet or a raise is told as the whole amount in
// front of the player: from the smallest to all the chips. Null when raising is not possible.
export interface Options { call: number; raise: { from: number; most: number } | null }
export interface OwnCards { cards: string[]; can: Options | null }

// The whole pot, with what is still in front of the players
export const potOf = ({ pots, bets }: Pick<HoldemView, 'pots' | 'bets'>) => [...pots.map(p => p.amount), ...Object.values(bets)].reduce((a, b) => a + b, 0);

export interface Standing { userId: number; place: number; score: number }
// In a tournament the ones who are out already have a place, and the rest are in the order of their chips
export function standingsOf(scores: Record<number, number>, out: Record<number, number>): Standing[] {
  const ids = Object.keys(scores).map(Number);
  const left = ids.filter(id => !(id in out));
  return ids.map(id => ({ userId: id, place: out[id] ?? 1 + left.filter(other => scores[other]! > scores[id]!).length, score: scores[id]! })).sort((a, b) => a.place - b.place);
}
