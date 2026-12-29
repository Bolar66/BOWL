import { CHIP, potOf, type HoldemView, type News, type Options, type Said } from '../../../../shared/holdem';
import { handName, rankName, RANKS, strengthOf } from '../../../../shared/poker';
import type { Term } from '../../cards/coach';
import { SUIT_NAMES } from '../../cards/fiftyTwoHand';
import { MARKERS, type Marker } from '../../cards/pucks';
import { playerIn, type Note } from '../cards/types';
import type { HoldemRoom, HoldemRoomInfo } from './types';

// What the game says in words

export const chips = (amount: number) => amount.toLocaleString('en-US');
const signed = (amount: number) => (amount > 0 ? `+${chips(amount)}` : amount < 0 ? `−${chips(-amount)}` : '0');
// In a tournament the chips are told, and in a table game how much has been won or lost
export const scoreText = (score: number, tournament: boolean) => (tournament ? chips(score) : signed(score));
export const placeName = (place: number) => `${place}${place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th'}`;

const RESULTS = ['show', 'end', 'over'];
export const isShowing = (phase: string) => RESULTS.includes(phase);

// The markers in front of a player. Between two players the dealer has two of them.
export const markersOf = (game: HoldemView, id: number): Marker[] => MARKERS.filter(role => ({ dealer: game.button, small: game.small, big: game.big })[role] === id);

export function saidText({ act, to }: Said): string {
  switch (act) {
    case 'fold': return 'Fold';
    case 'check': return 'Check';
    case 'call': return 'Call';
    case 'bet': return `Bet ${chips(to)}`;
    case 'raise': return `Raise to ${chips(to)}`;
    case 'all in': return 'All in';
  }
}

// The line under the name of a player
export function stateOf({ phase, game }: HoldemRoomInfo, id: number): { text: string; said: boolean } {
  if (!game) return { text: '', said: false };
  if (id in game.out) return { text: `Out, ${placeName(game.out[id]!)}`, said: false };
  const opened = game.open[id];
  if (opened && game.shared.length === 5 && isShowing(phase)) return { text: handName(strengthOf([...opened, ...game.shared])), said: true };
  const said = game.said[id];
  if (said) return { text: saidText(said), said: true };
  if (!game.in.includes(id)) return { text: 'Folded', said: false };
  if (game.chips[id] === 0 && !isShowing(phase)) return { text: 'All in', said: false };
  return { text: chips(game.chips[id] ?? 0), said: false };
}

// ---------- The own hand and the own turn ----------
export function ownHand(cards: readonly string[], shared: readonly string[]): string {
  if (cards.length < 2) return '';
  if (shared.length > 0) return handName(strengthOf([...cards, ...shared]));
  const [a, b] = [...cards].sort((x, y) => RANKS.indexOf(y[0]!) - RANKS.indexOf(x[0]!));
  if (a![0] === b![0]) return handName(strengthOf(cards));
  const high = rankName(a![0]!);
  return `${high[0]!.toUpperCase()}${high.slice(1)} and ${rankName(b![0]!)}${a![1] === b![1] ? `, both ${SUIT_NAMES[a![1]!]}` : ''}`;
}

export const callText = (call: number, left: number) => (call === 0 ? 'Check' : call >= left ? 'All in' : 'Call');
export const raiseWord = (game: HoldemView) => (Object.values(game.bets).some(bet => bet > 0) ? 'Raise' : 'Bet');

// The sizes that can be chosen with one press. A part of the pot is counted after the call, as at a real table.
export function sizesOf(game: HoldemView, myId: number, { call, raise }: Options): { name: string; to: number }[] {
  if (!raise) return [];
  const price = (game.bets[myId] ?? 0) + call;
  const pot = potOf(game) + call;
  const fit = (to: number) => Math.min(raise.most, Math.max(raise.from, Math.round(to / CHIP) * CHIP));
  const sizes = [{ name: 'Least', to: raise.from }, { name: 'Half pot', to: fit(price + pot / 2) }, { name: 'Pot', to: fit(price + pot) }];
  // The same amount only once, and all the chips are always told as an all-in
  return [...sizes.filter(({ to }, i) => to < raise.most && sizes.findIndex(size => size.to === to) === i), { name: 'All in', to: raise.most }];
}

// Is this the last hand? A tournament also ends when only bots have chips left.
function isLast(game: HoldemView, room: HoldemRoom): boolean {
  const left = game.seats.filter(id => !(id in game.out));
  return game.of === null ? left.length < 2 || left.every(id => playerIn(room, id).isBot) : game.hand >= game.of;
}

export interface Status { text: string; mine: boolean }
export function statusOf(room: HoldemRoom, myId: number): Status {
  const { phase, game, mine } = room;
  const quiet = (text: string): Status => ({ text, mine: false });
  if (!game) return quiet('');
  if (game.turn === myId) return { text: 'Your turn', mine: true };
  if (game.turn !== null) return quiet(`${playerIn(room, game.turn).username} decides`);
  if (phase === 'deal') return quiet('Dealing the cards');
  if (phase === 'show') return quiet('The cards are opened');
  if (phase === 'board' && Object.keys(game.open).length > 0) return quiet(game.shared.length === 5 ? 'The cards are opened' : 'Nobody can bet any more');
  return quiet(phase === 'end' ? (isLast(game, room) ? 'The results come next' : 'The next hand comes soon') : mine ? '' : 'You can join when this game ends');
}

// What the player reads instead of the buttons when there is nothing to decide in this hand
export function restingText(room: HoldemRoom, myId: number): string | null {
  const { game, phase, mine } = room;
  if (!game || !mine) return 'You are watching. You can join when this game ends.';
  if (myId in game.out) return `You finished ${placeName(game.out[myId]!)}. You can stay and watch the end.`;
  if (phase === 'deal' || phase === 'end' || phase === 'over') return null;
  if (!game.in.includes(myId)) return 'You folded. You are back in the next hand.';
  if (game.chips[myId] === 0) return 'You are all in. Now only the cards decide.';
  return null;
}

// ---------- The end of a hand ----------
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`);
export function resultOf(room: HoldemRoomInfo, myId: number): { title: string; text: string; mine: boolean } | null {
  const { game, phase } = room;
  if (!game || (phase !== 'end' && phase !== 'over') || game.wins.length === 0) return null;
  const nameOf = (id: number) => (id === myId ? 'You' : playerIn(room, id).username);
  const strength = (id: number) => (game.open[id] ? strengthOf([...game.open[id], ...game.shared]) : 0);
  const [first, ...rest] = game.wins;
  // Equal hands share the pot
  const equal = [first!, ...rest.filter(win => first!.name !== null && strength(win.by) === strength(first!.by))].sort((a, b) => Number(b.by === myId) - Number(a.by === myId));
  const others = rest.filter(win => !equal.includes(win));
  const total = equal.reduce((sum, win) => sum + win.amount, 0);
  const title = equal.length > 1 ? `${listed(equal.map(win => nameOf(win.by)))} share ${chips(total)}` : `${nameOf(first!.by)} ${first!.by === myId ? 'win' : 'wins'} ${chips(total)}`;
  const side = others.map(win => `${nameOf(win.by)} ${win.by === myId ? 'get' : 'gets'} ${chips(win.amount)}`).join(', ');
  return { title, text: [first!.name ?? 'Everybody else folded', side].filter(Boolean).join('. '), mine: game.wins.some(win => win.by === myId) };
}

// ---------- What has just happened ----------
export function noteOf(item: News, game: HoldemView, myId: number): Note | null {
  const note = (who: number, text: string, loud = false): Note => ({ n: item.n, who, text, loud });
  switch (item.kind) {
    case 'back': return note(item.to, `${chips(item.amount)} back`);
    case 'win': return note(item.win.by, `+${chips(item.win.amount)}`, true);
    case 'stack': return note(item.by, 'New chips');
    case 'show': return item.name === null && game.in.length > 1 ? note(item.by, item.by === myId ? 'Your cards stay hidden' : 'Keeps the cards hidden') : null;
    default: return null;
  }
}

const cardWords = (card: string) => `${rankName(card[0]!)} of ${SUIT_NAMES[card[1]!]}`;
// The same for a screen reader
export function tellNews(item: News, room: HoldemRoomInfo, myId: number): string {
  const me = (id: number) => id === myId;
  const name = (id: number) => (me(id) ? 'You' : playerIn(room, id).username);
  switch (item.kind) {
    case 'blinds': return `A new hand. ${item.small === null ? '' : `${name(item.small)} ${me(item.small) ? 'pay' : 'pays'} the small blind, and `}${name(item.big)} ${me(item.big) ? 'pay' : 'pays'} the big blind.`;
    case 'act': return `${name(item.by)}: ${saidText(item)}.`;
    case 'cards': return `On the table: ${item.cards.map(cardWords).join(', ')}.`;
    case 'back': return `${name(item.to)} ${me(item.to) ? 'get' : 'gets'} ${chips(item.amount)} back.`;
    case 'show': return `${name(item.by)}: ${item.name ?? 'keeps the cards hidden'}.`;
    case 'win': return `${name(item.win.by)} ${me(item.win.by) ? 'win' : 'wins'} ${chips(item.win.amount)}.`;
    case 'out': return `${name(item.by)} ${me(item.by) ? 'are' : 'is'} out of the game, ${placeName(item.place)}.`;
    case 'stack': return `${name(item.by)} ${me(item.by) ? 'get' : 'gets'} new chips.`;
  }
}

export function headingOf({ game }: HoldemRoom): { title: string; text: string | null } {
  if (!game) return { title: 'Texas Hold’em', text: null };
  const blinds = `blinds ${chips(game.blinds.small)}/${chips(game.blinds.big)}`;
  return game.of === null ? { title: 'BOWL Open', text: `Level ${game.level}, ${blinds}` } : { title: `Hand ${game.hand} of ${game.of}`, text: `B${blinds.slice(1)}` };
}

// What each player chooses for their own device (hooks/useChoice.ts)
export const HINTS = 'bowl-holdem-hints';
export const NAMED = 'bowl-holdem-names';

// Which of the hands in the list a name is about: 'Two pair, kings and fours' is 'two pair'
export function termOf(name: string): Term {
  const word = name.split(',')[0]!.toLowerCase();
  if (word.startsWith('pair')) return 'pair';
  if (word.startsWith('three')) return 'three of a kind';
  if (word.startsWith('four')) return 'four of a kind';
  return word.endsWith('high') ? 'high card' : word as Term;
}
