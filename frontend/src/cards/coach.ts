import {
  cardsOfHand, chanceToWin, drawsOf, handName, isUnbeatable, rankName, RANKS, strengthOf, type Draw, type HandKind,
} from '../../../shared/poker';

// The hints of Texas hold'em for a player who is learning: where the hand is going, what the player has, what could still come
// and what would be a sensible move. Everything is counted from the own cards and the shared ones, on the player's own device.
// The device does not even know the cards of the others.

export type Part = 'cards' | 'flop' | 'turn' | 'river' | 'showdown';
export const PARTS: { part: Part; name: string; about: string }[] = [
  { part: 'cards', name: 'Your cards', about: 'Two cards that only you see.' },
  { part: 'flop', name: 'Flop', about: 'The first three shared cards. Everybody can use them.' },
  { part: 'turn', name: 'Turn', about: 'The fourth shared card.' },
  { part: 'river', name: 'River', about: 'The fifth and last shared card.' },
  { part: 'showdown', name: 'Showdown', about: 'The cards are opened. The best five win the pot.' },
];
export const partOf = (shared: number, over: boolean): Part => (over ? 'showdown' : shared < 3 ? 'cards' : (['flop', 'turn', 'river'] as const)[shared - 3]!);

export type Move = 'fold' | 'check' | 'call' | 'bet' | 'raise';
export interface Situation {
  own: string[];
  shared: string[];
  // How many times each of the others who are still in has bet or raised in this hand
  rivals: number[];
  // The whole pot with the bets of this round, and what it costs to stay in
  pot: number;
  toCall: number;
}
// A text with a word that can be explained: [before, word, after]
export type Line = readonly [string, Term | null, string];
export interface Hint {
  name: string;
  // The cards that make it
  cards: string[];
  next: Line;
  chance: number;
  move: Move;
  why: string;
}

const SUIT_NAMES: Record<string, string> = { s: 'spade', h: 'heart', d: 'diamond', c: 'club' };
const byRank = (a: string, b: string) => RANKS.indexOf(b) - RANKS.indexOf(a);
const ranksIn = (cards: string[]) => [...new Set(cards.map(card => card[0]!))].sort(byRank);
const a = (word: string) => `${/^[ae]/.test(word) ? 'an' : 'a'} ${word}`;
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]!}`);
export const percent = (chance: number) => Math.round(chance * 100);

function aboutDraw({ kind, cards, chance }: Draw, last: boolean): Line {
  const suits = new Set(cards.map(card => card[1]));
  const what = kind === 'flush' && suits.size === 1 ? `One more ${SUIT_NAMES[cards[0]![1]!]!}`
    : ranksIn(cards).length <= 4 ? capital(listed(ranksIn(cards).map(rank => a(rankName(rank)))))
      : `${cards.length} of the cards left`;
  const article = kind === 'two pair' || kind.includes('of a kind') ? '' : 'a ';
  return [`${what} would make ${article}`, kind, `. ${last ? 'The chance is' : 'By the river the chance is'} ${percent(chance)}%.`];
}

function aboutStart([one, two]: string[], good: boolean): { name: string; next: Line } {
  const [high, low] = ranksIn([one!, two!]);
  if (!low) return { name: handName(strengthOf([one!, two!])), next: ['You already have a ', 'pair', '. That is a strong start.'] };
  const suited = one![1] === two![1];
  const name = `${capital(rankName(high!))} and ${rankName(low)}${suited ? `, both ${SUIT_NAMES[one![1]!]!}s` : ''}`;
  if (suited) return { name, next: [good ? 'A good start. Three more of the suit would make a ' : 'Three more of the suit would make a ', 'flush', '.'] };
  return { name, next: [good ? 'High cards are a good start: they make a high ' : 'Not much yet. You hope for a ', 'pair', '.'] };
}

// The share that everybody would have with equal cards, and how much better than that the own cards must be
const better = (rivals: number, by: number) => { const equal = 1 / (rivals + 1); return equal + (1 - equal) * by; };

function choose({ rivals, pot, toCall, shared }: Situation, chance: number, unbeatable: boolean): Pick<Hint, 'move' | 'why'> {
  const last = shared.length === 5;
  if (toCall === 0) {
    if (unbeatable) return { move: 'bet', why: 'Nobody can have a better hand. Ask for more chips.' };
    if (chance >= better(rivals.length, 0.2)) return { move: 'bet', why: last ? 'You are probably ahead. Ask for more chips.' : 'You are probably ahead. Make the others pay for the next card.' };
    return { move: 'check', why: last ? 'It costs nothing, and then the cards are opened.' : 'It costs nothing, and you see the next card.' };
  }
  const price = `It costs ${toCall} to win ${pot}.`;
  if (unbeatable) return { move: 'raise', why: 'Nobody can have a better hand. Ask for more chips.' };
  // The price is fair when the chance to win is at least the own share of the pot after paying
  if (chance < toCall / (pot + toCall) + 0.03) return { move: 'fold', why: `${price} These cards win too seldom for that.` };
  if (chance >= better(rivals.length, 0.45)) return { move: 'raise', why: 'You are probably ahead. Ask for more chips.' };
  return { move: 'call', why: `${price} These cards win often enough for that.` };
}

export function hintFor(situation: Situation, random: () => number = Math.random): Hint {
  const { own, shared, rivals } = situation;
  const chance = rivals.length === 0 ? 1 : chanceToWin(own, shared, rivals, random);
  const unbeatable = isUnbeatable(own, shared);
  const move = choose(situation, chance, unbeatable);
  if (shared.length < 3) return { ...aboutStart(own, chance >= better(rivals.length, 0.1)), cards: [], chance, ...move };
  const all = [...own, ...shared];
  const [draw] = drawsOf(own, shared);
  const next: Line = draw ? aboutDraw(draw, shared.length === 4)
    : unbeatable ? ['This is the best hand anybody can have now.', null, '']
      : shared.length === 5 ? ['No more cards will come. This is your ', 'hand', '.'] : ['The next card can hardly make this better.', null, ''];
  return { name: handName(strengthOf(all)), cards: cardsOfHand(all), next, chance, ...move };
}

// ---------- The words ----------
export type Term = HandKind | 'hand' | 'royal flush';
export interface Explained { term: Term; about: string; cards: string[]; core: number }
// From the best to the lowest. core: how many of the cards, from the left, make the hand.
export const HANDS: Explained[] = [
  { term: 'royal flush', about: 'The five highest cards of one suit. Nothing beats it.', cards: ['Ah', 'Kh', 'Qh', 'Jh', 'Th'], core: 5 },
  { term: 'straight flush', about: 'Five in a row, all of one suit.', cards: ['9s', '8s', '7s', '6s', '5s'], core: 5 },
  { term: 'four of a kind', about: 'Four cards of the same rank.', cards: ['Qs', 'Qh', 'Qd', 'Qc', '4h'], core: 4 },
  { term: 'full house', about: 'Three of one rank and two of another.', cards: ['Ks', 'Kh', 'Kd', '7c', '7h'], core: 5 },
  { term: 'flush', about: 'Five cards of the same suit, in any order.', cards: ['Ah', 'Jh', '8h', '6h', '2h'], core: 5 },
  { term: 'straight', about: 'Five cards in a row. The suits do not matter.', cards: ['9c', '8h', '7s', '6d', '5h'], core: 5 },
  { term: 'three of a kind', about: 'Three cards of the same rank.', cards: ['8s', '8h', '8c', 'Kd', '3s'], core: 3 },
  { term: 'two pair', about: 'Two cards of one rank and two of another.', cards: ['As', 'Ac', '9h', '9d', '5c'], core: 4 },
  { term: 'pair', about: 'Two cards of the same rank.', cards: ['Qh', 'Qs', 'Kd', '7c', '2d'], core: 2 },
  { term: 'high card', about: 'Nothing else, so the highest card counts.', cards: ['Ac', 'Jd', '8s', '5h', '3c'], core: 1 },
];

// The markers on the table
export const ROLES = [
  { role: 'dealer', name: 'Dealer button', about: 'This player deals, and from the flop on decides last, which is an advantage.' },
  { role: 'small', name: 'Small blind', about: 'The next player. Pays a small bet before the cards are dealt.' },
  { role: 'big', name: 'Big blind', about: 'The one after that. Pays twice as much.' },
] as const;
export const ROLES_MOVE = 'After every hand all three move to the next player, clockwise. With two players the dealer pays the small blind.';
export const paidBlind = (role: 'small' | 'big', amount: number) => `You are the ${role} blind, so you paid ${amount} before the cards.`;
