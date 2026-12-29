import { blindsOf, CHIP, STACK, type Act, type Blinds, type Happening, type HoldemGame, type News, type Options, type Pot, type Said, type Win } from '../../../../shared/holdem';
import { handName, POKER_DECK, strengthOf } from '../../../../shared/poker';
import { shuffle, type Random } from '../shuffle';

// Texas hold'em: the rules of one hand, by the rules of tournaments (no-limit). Only data and functions that change it: no
// clock, no connections and no chance of their own, so every rule can be tested on its own.

export interface Table {
  game: HoldemGame;
  // The players in the order in which they sit, clockwise. Somebody who is out keeps the place.
  seats: number[];
  hand: number;
  blinds: Blinds;
  // Places in the order. The button and the small blind may be at the place of somebody who is out.
  button: number;
  small: number;
  big: number;
  chips: Record<number, number>;
  // Who got cards, beginning from the left of the button
  dealt: number[];
  folded: number[];
  cards: Record<number, string[]>;
  deck: string[];
  shared: string[];
  // In front of the players in this round of bets, and all that they have paid in this hand
  bets: Record<number, number>;
  paid: Record<number, number>;
  // What everybody has to pay to stay in, and how much the last full bet or raise added
  price: number;
  step: number;
  // What the price was when each player decided last in this round
  decided: Record<number, number>;
  turn: number | null;
  // Who bet or raised last in this round, and how many times each player has done it in this hand
  last: number | null;
  raised: Record<number, number>;
  said: Record<number, Said>;
  open: Record<number, string[]>;
  wins: Win[];
  out: Record<number, number>;
  stacks: Record<number, number>;
  // Everybody's chips before the hand. They decide the places when two go out in the same hand.
  before: Record<number, number>;
  news: News[];
  told: number;
}

const NEWS = 14;
export function tell(table: Table, item: Happening) {
  table.told += 1;
  table.news = [...table.news, { ...item, n: table.told }].slice(-NEWS);
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const byId = <T>(ids: readonly number[], value: (id: number) => T) => Object.fromEntries(ids.map(id => [id, value(id)])) as Record<number, T>;
const has = (table: Table, id: number) => table.chips[id]! > 0;
// The players from this place on, clockwise. The place itself is the last one.
const after = (seats: readonly number[], place: number) => [...seats.slice(place + 1), ...seats.slice(0, place + 1)];
const nextWith = (table: Table, place: number) => table.seats.indexOf(after(table.seats, place).find(id => has(table, id))!);
export const stillIn = (table: Table) => table.dealt.filter(id => !table.folded.includes(id));
const withChips = (table: Table) => stillIn(table).filter(id => has(table, id));

export function newGame(game: HoldemGame, seats: number[], button: number): Table {
  const none = () => byId(seats, () => 0);
  return {
    game, seats, hand: 0, blinds: blindsOf(game, 1), button, small: button, big: button, chips: byId(seats, () => STACK), dealt: [], folded: [], cards: {}, deck: [], shared: [],
    bets: {}, paid: {}, price: 0, step: 0, decided: {}, turn: null, last: null, raised: {}, said: {}, open: {}, wins: [], out: {}, stacks: none(), before: {}, news: [], told: 0,
  };
}

// The big blind always moves to the next player who still has chips. The other two follow it, also to the place of somebody
// who is out: so nobody pays the big blind twice in a row or gets away without it (the dead button).
function moveButton(table: Table) {
  const { seats } = table;
  const alive = seats.filter(id => has(table, id));
  if (table.hand === 1) {
    table.small = alive.length === 2 ? table.button : nextWith(table, table.button);
    table.big = nextWith(table, table.small);
    return;
  }
  const { small, big } = table;
  table.big = nextWith(table, big);
  // Between two players the dealer pays the small blind
  if (alive.length === 2) table.small = table.button = nextWith(table, table.big);
  else [table.button, table.small] = [small, big];
}

// A blind is paid as far as the chips go
function pay(table: Table, id: number, amount: number) {
  const paid = Math.min(amount, table.chips[id]!);
  table.chips[id]! -= paid;
  table.bets[id]! += paid;
  table.paid[id]! += paid;
}

export function dealHand(table: Table, random: Random) {
  table.hand += 1;
  // A table game goes on with a new stack for everybody who lost the old one
  if (table.game === 'table') for (const id of table.seats) if (!has(table, id)) { table.chips[id] = STACK; table.stacks[id]! += 1; tell(table, { kind: 'stack', by: id }); }
  moveButton(table);
  const dealt = after(table.seats, table.button).filter(id => has(table, id));
  const deck = shuffle(POKER_DECK, random);
  // One card at a time, and the dealer gets the last one
  const cards = byId(dealt, id => [deck[dealt.indexOf(id)]!, deck[dealt.indexOf(id) + dealt.length]!]);
  Object.assign(table, {
    blinds: blindsOf(table.game, table.hand), dealt, cards, deck: deck.slice(dealt.length * 2), folded: [], shared: [], bets: byId(dealt, () => 0), paid: byId(dealt, () => 0),
    raised: byId(dealt, () => 0), said: {}, open: {}, wins: [], before: { ...table.chips }, decided: {}, last: null, turn: null,
  } satisfies Partial<Table>);
  const { small, big } = table.blinds;
  const first = table.seats[table.small]!;
  const second = table.seats[table.big]!;
  if (dealt.includes(first)) pay(table, first, small);
  pay(table, second, big);
  table.price = table.step = big;
  tell(table, { kind: 'blinds', small: dealt.includes(first) ? first : null, big: second });
  table.turn = nextToAct(table, table.big);
}

// ---------- Bets ----------
// What it costs to stay in. When nobody else can bet any more, only the chips that somebody has really paid are asked for.
function toCall(table: Table, id: number): number {
  const others = stillIn(table).filter(other => other !== id);
  const price = others.some(other => has(table, other)) ? table.price : Math.max(0, ...others.map(other => table.bets[other]!));
  return Math.max(0, price - table.bets[id]!);
}
function mustAct(table: Table, id: number): boolean {
  if (toCall(table, id) > 0) return true;
  return !(id in table.decided) && withChips(table).length > 1;
}
function nextToAct(table: Table, place: number): number | null {
  if (stillIn(table).length < 2) return null;
  return after(table.seats, place).find(id => table.dealt.includes(id) && !table.folded.includes(id) && has(table, id) && mustAct(table, id)) ?? null;
}

export function optionsOf(table: Table, id: number): Options | null {
  if (table.turn !== id) return null;
  const chips = table.chips[id]!;
  const call = Math.min(chips, toCall(table, id));
  const most = table.bets[id]! + chips;
  // An all-in that is smaller than a full raise does not let anybody raise again who has already decided
  const decided = table.decided[id];
  const open = decided === undefined || table.price - decided >= table.step;
  if (!open || most <= table.price || !withChips(table).some(other => other !== id)) return { call, raise: null };
  return { call, raise: { from: Math.min(most, table.price + table.step), most } };
}

export type Move = { do: 'fold' } | { do: 'call' } | { do: 'raise'; to: number };

// Is false when the move is not allowed. Then nothing has changed.
export function act(table: Table, id: number, move: Move): boolean {
  const can = optionsOf(table, id);
  if (!can) return false;
  let said: Act;
  if (move.do === 'fold') {
    table.folded = [...table.folded, id];
    said = 'fold';
  } else if (move.do === 'call') {
    pay(table, id, can.call);
    said = can.call === 0 ? 'check' : has(table, id) ? 'call' : 'all in';
  } else {
    const { raise } = can;
    if (!raise || move.to % CHIP !== 0 || move.to < raise.from || move.to > raise.most) return false;
    const added = move.to - table.price;
    said = move.to === raise.most ? 'all in' : table.price === 0 ? 'bet' : 'raise';
    pay(table, id, move.to - table.bets[id]!);
    // A full raise sets the size of the next one
    if (added >= table.step) table.step = added;
    table.price = move.to;
    table.last = id;
    table.raised[id]! += 1;
  }
  table.decided[id] = table.price;
  table.said = { ...table.said, [id]: { act: said, to: table.bets[id]! } };
  tell(table, { kind: 'act', by: id, act: said, to: table.bets[id]! });
  table.turn = nextToAct(table, table.seats.indexOf(id));
  return true;
}

// The bets go to the middle. What nobody could call goes back first.
export function collect(table: Table) {
  const [most, second] = [...table.dealt].sort((a, b) => table.bets[b]! - table.bets[a]!);
  const extra = table.bets[most!]! - table.bets[second!]!;
  if (extra > 0) {
    table.chips[most!]! += extra;
    table.paid[most!]! -= extra;
    // The blinds are not a bet that somebody made
    if (table.last === most) tell(table, { kind: 'back', to: most!, amount: extra });
  }
  Object.assign(table, { bets: byId(table.dealt, () => 0), said: {}, turn: null });
}

// The main pot and the side pots. Whoever is all in can win only as much from each of the others as they have paid themself.
export function potsOf(table: Table): Pot[] {
  const inside = (id: number) => table.paid[id]! - table.bets[id]!;
  const left = stillIn(table);
  const pots: Pot[] = [];
  let before = 0;
  for (const level of [...new Set(left.map(inside))].filter(n => n > 0).sort((a, b) => a - b)) {
    const amount = sum(table.dealt.map(id => Math.min(inside(id), level) - Math.min(inside(id), before)));
    const players = left.filter(id => inside(id) >= level);
    const same = pots[pots.length - 1];
    if (same && same.for.length === players.length) same.amount += amount;
    else pots.push({ amount, for: players });
    before = level;
  }
  // Somebody has paid more than anybody who is left, and given up
  const rest = sum(table.dealt.map(id => Math.max(0, inside(id) - before)));
  if (rest > 0) { const last = pots[pots.length - 1]; if (last) last.amount += rest; else pots.push({ amount: rest, for: left }); }
  return pots;
}

// Nobody can bet any more, but the winner is not known yet: the hands are opened before the rest of the cards
export const isRunOut = (table: Table) => stillIn(table).length > 1 && withChips(table).length < 2;
export function openAll(table: Table) {
  table.open = byId(stillIn(table), id => table.cards[id]!);
}

// The next shared cards: three of them, or one
export function openNext(table: Table) {
  const cards = table.deck.splice(0, table.shared.length === 0 ? 3 : 1);
  table.shared = [...table.shared, ...cards];
  Object.assign(table, { price: 0, step: table.blinds.big, decided: {}, last: null } satisfies Partial<Table>);
  tell(table, { kind: 'cards', cards });
  table.turn = nextToAct(table, table.button);
}

// ---------- The end of a hand ----------
const strength = (table: Table, id: number) => strengthOf([...table.cards[id]!, ...table.shared]);
const nameOf = (table: Table, id: number) => handName(strength(table, id));

// The one who bet last shows first, or the first player from the left of the button. Whoever is already beaten keeps the cards
// hidden.
export function showHands(table: Table) {
  const left = stillIn(table);
  const order = table.last !== null && left.includes(table.last) ? [...left.slice(left.indexOf(table.last)), ...left.slice(0, left.indexOf(table.last))] : left;
  const all = Object.keys(table.open).length > 0;
  const shown: number[] = [];
  for (const id of order) {
    const beaten = shown.some(other => table.paid[other]! >= table.paid[id]! && strength(table, other) > strength(table, id));
    if (beaten && !all) { tell(table, { kind: 'show', by: id, name: null }); continue; }
    shown.push(id);
    table.open = { ...table.open, [id]: table.cards[id]! };
    tell(table, { kind: 'show', by: id, name: nameOf(table, id) });
  }
}

// Every pot goes to the best hand in it. Equal hands share it, and the odd chip goes to the first winner from the left of the
// button.
export function payPots(table: Table) {
  const left = stillIn(table);
  const got = new Map<number, number>();
  for (const pot of potsOf(table)) {
    const best = left.length > 1 ? Math.max(...pot.for.map(id => strength(table, id))) : 0;
    const winners = left.length > 1 ? pot.for.filter(id => strength(table, id) === best) : pot.for;
    const share = Math.floor(pot.amount / CHIP / winners.length) * CHIP;
    let odd = pot.amount - share * winners.length;
    for (const id of winners) {
      const extra = Math.min(CHIP, odd);
      odd -= extra;
      got.set(id, (got.get(id) ?? 0) + share + extra);
    }
  }
  table.paid = byId(table.dealt, () => 0);
  table.wins = [...got].sort((a, b) => b[1] - a[1]).map(([by, amount]) => ({ by, amount, name: left.length > 1 ? nameOf(table, by) : null }));
  for (const win of table.wins) { table.chips[win.by]! += win.amount; tell(table, { kind: 'win', win }); }
  if (table.game === 'tournament') sendOut(table);
}

// Of two who go out in the same hand, the one who had more chips before it is placed higher
function sendOut(table: Table) {
  const gone = table.dealt.filter(id => !has(table, id));
  const left = table.seats.filter(id => has(table, id)).length;
  for (const id of gone) {
    const place = left + 1 + gone.filter(other => table.before[other]! > table.before[id]!).length;
    table.out[id] = place;
    tell(table, { kind: 'out', by: id, place });
  }
}

// What a player has won so far. The stacks that were given are not won.
export const scoresOf = ({ game, seats, chips, stacks }: Table) => byId(seats, id => chips[id]! - (game === 'table' ? STACK * (1 + stacks[id]!) : 0));
