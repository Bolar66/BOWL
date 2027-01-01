import type { HoldemPhase, HoldemView, OwnCards } from '../../../shared/holdem';
import { cardsOfHand } from '../../../shared/poker';
import type { AvatarData } from '../components/Avatar';
import type { StackSpot } from './chips';
import type { CardSpot } from './deck';
import { layoutOf } from './hand';
import { placeOwn } from './holdemHand';
import type { Seated } from './people';
import { aboveHead, atEdge, besideCards, betInName, inFront, seatAngles, type Places, type Spot } from './places';
import { shownPots } from './pots';
import type { Build, TableScene } from './stage';

// Tells the table what a hand of Texas hold'em looks like: the cards, the chips of everybody, the bets, the pots and the markers
// that go around

export interface HoldemTableState {
  phase: HoldemPhase;
  view: HoldemView;
  mine: OwnCards | null;
  myId: number;
  who: (userId: number) => AvatarData & { connected?: boolean };
  // The cards that a hint is about rise a little
  taught: readonly string[];
  // In pixels from the top: where the buttons begin, and where the part ends that the page leaves free
  dock: number;
  free: number;
  // Is something open beside the table on a phone on its side?
  crowded: boolean;
}

const DEAL_MS = 70;
const FLOP_MS = 130;
const PUCK = 0.33;
// How far from the middle two open cards are still in the picture of a phone
const SEEN = 1.0;
// The hall cheers for a pot of this many big blinds
const BIG_POT = 30;

// Beside another marker of the same player, towards the middle
function nextTo({ board }: Places, { x, z }: Spot): Spot {
  const [dx, dz] = [board.x - x, board.z - z];
  const long = Math.hypot(dx, dz) || 1;
  return { x: x + (dx / long) * PUCK, y: 0, z: z + (dz / long) * PUCK };
}

// The cards that make the winning hands, when they have been opened
export function winningCards({ wins, open, shared }: Pick<HoldemView, 'wins' | 'open' | 'shared'>): Set<string> {
  return new Set(wins.flatMap(({ by }) => (open[by] && shared.length === 5 ? cardsOfHand([...open[by], ...shared]) : [])));
}

// What a player did last, for their puppet
function lastDeed(news: HoldemView['news'], id: number): Seated['did'] {
  const item = [...news].reverse().find(n => n.kind === 'act' && n.by === id);
  if (item?.kind !== 'act') return null;
  return { key: String(item.n), gesture: item.act === 'fold' ? 'fold' : item.act === 'check' ? 'knock' : 'push' };
}

export const buildHoldem = (table: HoldemTableState): Build => (places, view): TableScene => {
  const { phase, view: game, mine, myId, who, taught, dock, free, crowded } = table;
  const { tall, card, small, board, pot } = places;
  const start = Math.max(0, game.seats.indexOf(myId));
  const others = [...game.seats.slice(start + 1), ...game.seats.slice(0, start)];
  const angles = seatAngles(others.length, tall, true);
  const angleOf = (id: number) => (id === myId ? 180 : angles[others.indexOf(id)]!);
  const dealing = phase === 'deal';
  const done = phase === 'end' || phase === 'over';
  const showing = done || phase === 'show';
  const won = new Map(done ? game.wins.map(win => [win.by, win.amount]) : []);
  const best = winningCards(done ? game : { ...game, wins: [] });
  const low = layoutOf(view) === 'low';
  const waitOf = (id: number, i: number) => (dealing ? (game.dealt.indexOf(id) + i * game.dealt.length) * DEAL_MS : 0);

  const cards: CardSpot[] = [];
  const stacks: StackSpot[] = [];
  const labels: TableScene['labels'] = {};
  // What is bet now, and in this hand: a new round has new stacks
  const betKey = (id: number) => `bet${game.hand}-${game.shared.length}-${id}`;
  // What somebody has just won lies in front of them until the next hand
  const winTo = (id: number, at: Spot, to: Spot) => {
    const amount = won.get(id);
    if (amount) stacks.push({ key: `win${game.hand}-${id}`, amount, at, from: pot, to });
  };

  others.forEach((id, k) => {
    const angle = angles[k]!;
    const shown = game.open[id];
    // The name of somebody whose cards are open goes above the head, so that it does not cover them
    // On an upright phone the names are always above the heads, so that they never cover the cards on the table
    if (tall || shown) labels[`seat${id}`] = aboveHead(places, angle);
    else labels[`seat${id}`] = { ...atEdge(places.table, angle, 0.1), y: 0.06 };
    const near = inFront(places, angle, shown ? (tall ? 0.72 : 0.3) : tall ? 0.42 : 0.4);
    // Open cards at the sides come nearer to the middle, but not over the shared cards
    const aside = Math.sign(angle);
    if (shown && Math.abs(angle) > 50) {
      if (!tall) near.x -= aside * 0.34;
      else if (others.length < 4) Object.assign(near, { x: aside * SEEN, z: Math.min(near.z, pot.z) });
    }
    if (game.in.includes(id)) {
      for (const i of [0, 1]) {
        const side = (i - 0.5) * small * (shown ? 1.06 : 0.52);
        cards.push({
          key: `h${game.hand}-${id}-${i}`, face: shown?.[i] ?? null, up: !!shown, size: small * (shown ? 1.22 : 1), wait: waitOf(id, i), enter: 'deal', move: shown ? 'open' : 'slide',
          look: !shown ? 'plain' : best.size > 0 && !won.has(id) ? 'aside' : 'lit',
          at: { x: near.x + side, y: shown ? 0.16 : 0.012 + i * 0.022, z: near.z, tilt: shown ? -0.75 : -Math.PI / 2, roll: shown ? 0 : (i - 0.5) * -0.24 },
        });
      }
    }
    const pile = atEdge(places.table, angle + (angle <= 0 ? -1 : 1) * (Math.abs(angle) > 50 ? 9.5 : angle ? 12 : 17), -0.5);
    const amount = game.chips[id]! - (won.get(id) ?? 0);
    if (!tall && amount > 0) stacks.push({ key: `stack${id}`, amount, at: pile });
    // Upright, the bet of somebody at the side stays above the row of the shared cards, with its amount beside it
    const beside = tall && Math.abs(angle) > 50;
    const front = inFront(places, angle, !tall ? 0.46 : beside ? 0.72 : 0.9);
    if (!tall) front.x += angle > 0 ? -0.62 : 0.62;
    if (game.bets[id]) {
      stacks.push({ key: betKey(id), amount: game.bets[id], at: front, to: pot });
      if (!betInName(angle, tall)) labels[`bet${id}`] = beside ? { x: front.x - aside * 0.32, y: 0, z: front.z - 0.04 } : { x: front.x, y: 0, z: front.z + (tall ? 0.24 : 0.27) };
    }
    winTo(id, front, pile);
  });

  // The own cards in front. When the player has given up they are in the shade.
  const folded = !game.in.includes(myId);
  const held = mine?.cards ?? [];
  const own = placeOwn(held, view, dock);
  own.cards.forEach(({ card: face, px, py, roll }, i) => cards.push({
    key: `me${game.hand}-${i}`, face, up: true, size: own.w, wait: waitOf(myId, i), enter: 'deal', move: 'slide', look: folded ? 'dim' : showing && won.has(myId) ? 'lit' : 'plain',
    at: { px, py: py - (taught.includes(face) || (won.has(myId) && best.has(face)) ? own.w * 0.1 : 0) + (folded ? own.w * 0.16 : 0), roll, near: i },
  }));

  game.shared.forEach((face, i) => {
    const marked = best.size > 0 ? best.has(face) : taught.includes(face);
    cards.push({
      key: `b${game.hand}-${i}`, face, up: true, size: card, wait: game.shared.length === 3 ? i * FLOP_MS : 0, enter: 'draw', move: 'slide', look: best.size > 0 ? (marked ? 'lit' : 'dim') : marked ? 'lit' : 'plain',
      at: { x: board.x + (i - 2) * card * 1.1, y: marked ? 0.12 : 0.012, z: board.z },
    });
  });

  const mineAt = tall ? { x: -0.62, y: 0, z: 1.72 } : { x: -1.75, y: 0, z: 1.35 };
  if (myId in game.chips) {
    const amount = game.chips[myId]! - (won.get(myId) ?? 0);
    if (amount > 0) stacks.push({ key: 'mine', amount, at: mineAt });
    if (game.bets[myId]) {
      stacks.push({ key: betKey(myId), amount: game.bets[myId], at: places.myBet, to: pot });
      labels[`bet${myId}`] = { x: places.myBet.x + (tall ? 0.31 : 0.36), y: 0.03, z: places.myBet.z };
    }
    winTo(myId, places.myBet, mineAt);
  }
  const pots = shownPots(game);
  pots.forEach((amount, i) => {
    const { x, z, dx } = pots.length > 1 ? { x: pot.x + (i - (pots.length - 1) / 2) * (tall ? 0.86 : 1.16) - 0.2, z: pot.z, dx: tall ? 0.36 : 0.48 }
      // On a phone it is below the shared cards, because the bets of the others need all the room above them. On a wide screen
      // it gives way to the bet of a player who sits opposite.
      : tall ? { x: -0.42, z: 1.06, dx: 0.54 } : angles.includes(0) ? { x: 0, z: pot.z, dx: -0.56 } : { x: -0.36, z: pot.z, dx: 0.52 };
    stacks.push({ key: `pot${game.hand}-${i}`, amount, at: { ...pot, x, z } });
    labels[`pot${i}`] = { x: x + dx, y: 0.04, z };
  });

  const dealer = besideCards(places, angleOf(game.button));
  const markers: TableScene['markers'] = { dealer, big: besideCards(places, angleOf(game.big)) };
  if (game.small !== null) markers.small = game.small === game.button ? nextTo(places, dealer) : besideCards(places, angleOf(game.small));

  const acting = game.turn;
  const winner = game.wins[0]?.by;
  const opened = Object.keys(game.open).length > 0;
  const lean = showing && opened ? 1 : game.shared.length === 5 ? 0.75 : game.shared.length === 4 ? 0.4 : 0;
  return {
    others: others.map((id, k) => ({
      who: who(id), angle: angles[k]!, acting: acting === id,
      did: lastDeed(game.news, id),
      feels: game.helped.includes(id) ? 'asleep' : done && game.dealt.includes(id) && game.in.includes(id) ? 'sad' : game.in.includes(id) && (showing || game.chips[id] === 0) ? 'tense' : 'plain',
      state: won.has(id) ? 'won' : id in game.out || !game.in.includes(id) ? 'out' : who(id).connected === false ? 'away' : 'in',
    })),
    cards, stacks, markers, labels, turn: acting === null ? null : { angle: angleOf(acting), left: 1 },
    still: acting !== null && acting === myId, news: `${game.of === null ? `Level ${game.level}` : `Hand ${game.hand} of ${game.of}`}, blinds ${game.blinds.small}/${game.blinds.big}`,
    from: { ...places.deck, y: 0.05 }, to: { ...places.deck, y: 0.02 },
    close: lean * (tall ? 0.5 : 1),
    // The table rises so that the shared cards and the names are seen above the hint
    lift: tall ? Math.min(view.h * 0.185, Math.max(0, view.h * 0.583 + 50 - free)) : low ? (crowded ? 32 : 10) : 0,
    free,
    // Below the cards of those who sit next to the player
    namesUp: tall ? -0.05 : 0,
    // Whose turn it is can be seen without turning the head, but the winner has to be seen
    glance: !done,
    gaze: done && winner !== undefined && winner !== myId ? angleOf(winner) : acting !== null && acting !== myId ? angleOf(acting) : null,
    party: (phase === 'over' && won.has(myId)) || (done && opened && Math.max(0, ...won.values()) >= game.blinds.big * BIG_POT),
  };
};
