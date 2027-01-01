import { faceOf, type LastCardPhase, type LastCardView, type OwnCards } from '../../../shared/lastCard';
import type { AvatarData } from '../components/Avatar';
import type { CardSpot } from './deck';
import { CARD_RATIO } from './faces';
import type { Mood } from './kitchen';
import { roundOf } from './kitchenTable';
import { chance, fan } from './fan';
import { layoutOf, RISE } from './hand';
import { pictureOf, placeHand } from './lastCardHand';
import type { Move } from './moves';
import type { Seated } from './people';
import { aboveHead, atEdge, seatAngles, type Places } from './places';
import type { Build, TableScene } from './stage';

// Tells the table what a game of Last Card looks like: the fans of the others, the thrown cards, the pile and the own hand

export interface LastCardTable {
  phase: LastCardPhase;
  view: LastCardView;
  mine: OwnCards | null;
  myId: number;
  who: (userId: number) => AvatarData & { connected?: boolean };
  // The own cards that may be thrown now; null when it is not the player's turn
  may: readonly number[] | null;
  // The part of the time that is left, from 0 to 1
  left: number;
  // How much of the picture is under the bottom edge of a phone
  bottom: number;
}

const DEAL_MS = 1500;
// The card on top gives way when the next one is about to land
const SETTLE_MS = 200;
// The hands are opened one card after another
const OPEN_MS = 55;
const DRAW_MS = 150;
// One card in the picture of the pile is this many real cards
const PILE = 7;
// So many of the thrown cards are seen. More of them would only hide which one is the last.
const SEEN = 4;
// The last one lies on the others, so its far edge is a little higher
const LEAN = 0.075;

// Cards that are thrown at once land one after another
const NEXT_MS = 170;

// The cards of the latest throw, the first one first. Each of them is news of its own.
function thrownLast(news: LastCardView['news']): number[] {
  const cards: number[] = [];
  let by: number | null = null;
  for (const item of [...news].reverse()) {
    if (item.kind !== 'throw') { if (by === null) continue; break; }
    if (by !== null && item.by !== by) break;
    by = item.by;
    cards.unshift(item.card);
  }
  return cards;
}

const pileAt = ({ tall }: Places) => (tall ? { x: 1.02, z: 1.12 } : { x: -1.78, z: 0.6 });

// How a card is thrown tells what it does
function throwOf(card: number): Move {
  const { sign } = faceOf(card);
  return sign === '+2' || sign === '+4' ? 'slam' : sign === 'reverse' || sign === 'wild' ? sign : 'throw';
}

// What a player did last, for their puppet
function lastDeed(news: LastCardView['news'], id: number): Seated['did'] {
  for (const item of [...news].reverse()) {
    const key = String(item.n);
    if ('by' in item && item.by === id) {
      if (item.kind === 'throw') return { key, gesture: throwOf(item.card) === 'slam' ? 'slap' : 'throw' };
      if (item.kind === 'draw') return { key, gesture: 'take' };
      if (item.kind === 'said') return { key, gesture: 'wave' };
      return { key, gesture: 'knock' };
    }
  }
  return null;
}

export const buildLastCard = (table: LastCardTable): Build => (places, view): TableScene => {
  const { phase, view: game, mine, myId, who, may } = table;
  const { tall, small, board } = places;
  const start = Math.max(0, game.seats.indexOf(myId));
  const others = [...game.seats.slice(start + 1), ...game.seats.slice(0, start)];
  const angles = seatAngles(others.length, tall);
  const angleOf = (id: number) => (id === myId ? 180 : angles[others.indexOf(id)]!);
  const ended = phase === 'round' || phase === 'over';
  const open = ended ? game.result : null;
  const latest = game.news[game.news.length - 1];
  const drew = latest?.kind === 'draw' ? latest : null;
  const dealt = (order: number, i: number) => (phase === 'deal' ? ((i * game.seats.length + order) / (game.seats.length * 7)) * DEAL_MS : 0);
  const waitOf = (id: number, i: number, n: number) => {
    if (phase === 'deal') return dealt(game.seats.indexOf(id), i);
    return drew?.by === id ? Math.max(0, i - (n - drew.count)) * DRAW_MS : 0;
  };

  const acting = ended ? null : game.turn;
  const playing = phase === 'play' && acting !== null;
  const enter: Move = phase === 'deal' ? 'deal' : 'draw';
  const pile = pileAt(places);
  const cards: CardSpot[] = [];
  const labels: TableScene['labels'] = {};
  others.forEach((id, k) => {
    const angle = angles[k]!;
    const hand = open?.hands[id];
    const n = hand ? hand.length : game.cards[id] ?? 0;
    for (let i = 0; i < n; i++) {
      cards.push({
        key: `r${game.round}-${id}-${i}`, face: hand ? pictureOf(hand[i]!) : null, up: !!hand, size: small * (hand ? 1.12 : 1),
        look: playing && acting !== id ? 'aside' : 'plain', wait: hand ? i * OPEN_MS : waitOf(id, i, n), enter, move: hand ? 'open' : 'slide', side: i % 2 ? 1 : -1, at: fan(places, angle, i, n, !!hand),
      });
    }
    // Above the head, so that nothing on the table is covered
    labels[`seat${id}`] = aboveHead(places, angle);
    // On the cards that they hold
    labels[`stamp${id}`] = { ...atEdge(places.table, angle, -0.12), y: 0.3 };
  });

  // The last card lies straight, big and bright on top. Only the corners of the ones before it are seen, in the shade.
  const wide = tall ? 0.74 : 0.9;
  const shown = game.bowl.slice(-SEEN);
  const latestThrow = thrownLast(game.news);
  shown.forEach((card, i) => {
    const top = i === shown.length - 1;
    const by = game.news.find(n => n.kind === 'throw' && n.card === card);
    const from = by?.kind === 'throw' && by.by !== myId ? fan(places, angleOf(by.by), 0, 1, false) : undefined;
    const dz = top ? 0.02 : chance(card, 2) * 0.2;
    cards.push({
      key: `c${card}`, face: pictureOf(card, top ? game.colour : null), up: true, size: wide * (top ? 1 : 0.82), look: top ? 'lit' : 'under',
      enter: phase === 'deal' ? 'open' : throwOf(card), move: top ? throwOf(card) : 'slide', side: top && faceOf(card).sign === 'reverse' ? -game.direction : chance(card, 4) > 0 ? 1 : -1,
      wait: phase === 'deal' ? DEAL_MS + 100 : latestThrow.includes(card) ? latestThrow.indexOf(card) * NEXT_MS : top ? 0 : SETTLE_MS,
      ...(from && { start: { at: from, size: small } }),
      at: {
        x: board.x + (top ? 0 : chance(card, 1) * 0.3),
        // The cards are parallel, and far enough from each other that a bent corner never comes through the next one
        // The near edge of the last one is above the bent middle of the card under it
        y: 0.035 + i * 0.032 + (top ? 0.05 + (Math.sin(LEAN) * wide * CARD_RATIO) / 2 : 0),
        z: board.z + dz,
        tilt: -Math.PI / 2 + (top ? LEAN : 0), roll: top ? chance(card, 3) * 0.16 : (chance(card, 5) > 0 ? 1 : -1) * (0.38 + chance(card, 3) * 0.3),
      },
    });
  });
  // The colour to follow is told under the cards. A change of the direction is told over them, or on the free part of a narrow table
  const round = roundOf(places);
  labels.colour = { x: board.x, y: 0.04, z: board.z + round * (tall ? 1.05 : 0.9) };
  labels.way = tall ? { x: 0, y: 0, z: 1.86 } : { x: board.x, y: 0.1, z: board.z - round * 1.05 };

  const high = Math.ceil(game.pile / PILE);
  for (let i = 0; i < high; i++) {
    cards.push({ key: `pile${i}`, face: null, up: false, size: tall ? 0.5 : 0.58, at: { x: pile.x + chance(i, 4) * 0.025, y: 0.012 + i * 0.02, z: pile.z + chance(i, 5) * 0.025, roll: 0.16 + chance(i, 6) * 0.07 } });
  }
  // On its near edge on a tall screen, where the buttons are close
  labels.pile = { x: pile.x, y: tall ? 0.1 : 0, z: pile.z + (tall ? 0.33 : 0.56) };

  const own = mine ? placeHand(mine.hand, view, table.bottom) : null;
  own?.cards.forEach(({ card, px, py, roll }, near) => {
    const can = may?.includes(card);
    cards.push({
      key: `c${card}`, face: pictureOf(card), up: true, size: own.w, look: may && !can ? 'dim' : 'plain', enter, move: phase === 'deal' ? 'deal' : 'slide',
      wait: waitOf(myId, mine!.hand.indexOf(card), mine!.hand.length), at: { px, py: can ? py - own.h * RISE : py, roll, near },
    });
  });

  const winner = open?.winner ?? null;
  // A round that is lost or a hand full of new cards makes a puppet sad, and somebody who is about to win makes it tense
  const few = (id: number) => (game.cards[id] ?? 7) === 1;
  const feels = (id: number): Seated['feels'] => {
    if (ended) return 'sad';
    if (game.helped.includes(id)) return 'asleep';
    if (drew?.by === id && drew.count > 1) return 'sad';
    return few(id) ? 'glad' : game.seats.some(other => other !== id && few(other)) ? 'tense' : 'plain';
  };
  const layout = layoutOf(view);
  const free = own ? own.top : view.h;
  return {
    others: others.map((id, k) => ({
      who: who(id), angle: angles[k]!, acting: acting === id, aside: playing && acting !== id,
      state: winner === id ? 'won' : who(id).connected === false ? 'away' : 'in', did: lastDeed(game.news, id), feels: feels(id),
    })),
    cards, stacks: [], markers: {}, labels,
    turn: acting === null ? null : { angle: angleOf(acting), left: table.left },
    still: acting === myId, news: '',
    // Above the pile, which is near the edge of a tall screen
    namesUp: tall ? 0.115 : 0,
    from: { ...pile, y: 0.05 + high * 0.02, roll: 0.16 }, to: { ...pile, y: 0.02 },
    // During a round the cards that go away are only covered by the others
    quiet: phase !== 'deal',
    // The turns change so fast that the player looks at the middle all the time. On a phone the winner may be out of the picture.
    gaze: tall && winner !== null && winner !== myId ? angleOf(winner) : null,
    close: ended ? 0 : Math.min(...others.map(id => game.cards[id] ?? 7), mine?.hand.length ?? 7) <= 2 ? 0.6 : 0,
    lift: layout === 'tall' ? Math.max(0, view.h * 0.7 - free) * 0.55 + view.h * 0.05 : layout === 'low' ? 42 : view.h * 0.03,
    free, party: winner === myId,
  };
};

const THRILLS = ['doubt', 'said', 'caught'];
// What the kitchen itself shows of the game
export function moodOf({ view: { colour, direction, news, result }, phase }: Pick<LastCardTable, 'view' | 'phase'>): Mood {
  const thrill = news.reduce((last, n) => (THRILLS.includes(n.kind) || (n.kind === 'draw' && n.count > 2) ? n.n : last), 0);
  const turns = news.reduce((last, n) => (n.kind === 'reverse' ? n.n : last), 0);
  return { colour: colour ?? 'jade', direction, turns, thrills: thrill + (result && phase !== 'play' ? 0.5 : 0) };
}
