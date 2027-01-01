import { takerOf, type FiftyTwoPhase, type FiftyTwoView, type OwnHand } from '../../../shared/fiftyTwo';
import type { AvatarData } from '../components/Avatar';
import type { CardSpot, OnTable } from './deck';
import { chance, fan } from './fan';
import { handTop, placeHand } from './fiftyTwoHand';
import { layoutOf, RISE } from './hand';
import { BOWL, sideBowl } from './kitchenTable';
import type { Seated } from './people';
import { aboveHead, atEdge, seatAngles, type Places, type Spot } from './places';
import type { Build, TableScene } from './stage';

// Tells the table what a game of 52 looks like: the hands, the trick in the middle, and the cards that have been played in front
// of each player

export interface FiftyTwoTable {
  phase: FiftyTwoPhase;
  view: FiftyTwoView;
  mine: OwnHand | null;
  myId: number;
  who: (userId: number) => AvatarData & { connected?: boolean };
  // The own cards that are up: chosen to be changed, or playable now. Null when there is nothing to choose.
  up: readonly string[] | null;
  // The cards that cannot be played are dim
  only: boolean;
  bottom: number;
}

const DEAL_MS = 1300;
const SWAP_MS = 130;
const OPEN_MS = 55;
// One card in the picture of the pack is this many real cards
const PILE = 6;
// So many of the changed cards are seen in the bowl
const SEEN = 6;
// A new changed card is not in the bowl before the old one has flown there
const FALL_MS = 400;

const packAt = ({ tall }: Places) => (tall ? { x: 1.02, z: 1.18 } : { x: 1.46, z: 0.22 });

// The card of each player lies on their own side of the middle
function trickAt({ tall, board }: Places, angle: number): OnTable {
  const a = (angle * Math.PI) / 180;
  // On a phone the names of the players at the sides are where their cards would be, so those lie beside the player's own
  if (tall && Math.abs(angle) > 50 && angle !== 180) return { x: board.x + Math.sign(angle) * 0.49, y: 0.03, z: board.z + 0.44 };
  const [rx, rz] = tall ? [0.86, 0.42] : [0.86, 0.44];
  return { x: board.x + Math.sin(a) * rx, y: 0.03, z: board.z + 0.04 - Math.cos(a) * rz };
}
// The played cards are in a row in front of the player
function playedAt(places: Places, angle: number, i: number): OnTable {
  const { tall, small } = places;
  const step = small * 0.42;
  if (angle === 180) return { x: (i - 2) * step * 1.25, y: 0.02 + i * 0.012, z: tall ? 1.62 : 1.26 };
  const at = atEdge(places.table, angle, Math.abs(angle) > 80 ? -0.86 : tall ? -0.62 : -0.6);
  return { x: at.x + (i - 2) * step, y: 0.02 + i * 0.012, z: at.z };
}

// The marker of the dealer is on the outer side of the cards, where nothing else is
function dealerAt({ table, tall }: Places, angle: number): Spot {
  if (angle === 180) return tall ? { x: 0.2, y: 0, z: 2.1 } : { x: 0.98, y: 0, z: 1.1 };
  const side = angle > 0 ? 1 : -1;
  return atEdge(table, angle + side * (Math.abs(angle) > 50 ? 17 : 19), -0.3);
}

// What a player did last, for their puppet
function lastDeed(news: FiftyTwoView['news'], id: number): Seated['did'] {
  const item = [...news].reverse().find(n => 'by' in n && n.by === id);
  if (!item) return null;
  return { key: String(item.n), gesture: item.kind === 'play' ? 'throw' : item.kind === 'say' ? (item.pass ? 'knock' : 'wave') : 'take' };
}

export const buildFiftyTwo = (table: FiftyTwoTable): Build => (places, view): TableScene => {
  const { phase, view: game, mine, myId, who, up, only } = table;
  const { tall, small } = places;
  const start = Math.max(0, game.seats.indexOf(myId));
  const others = [...game.seats.slice(start + 1), ...game.seats.slice(0, start)];
  const angles = seatAngles(others.length, tall);
  const angleOf = (id: number) => (id === myId ? 180 : angles[others.indexOf(id)]!);
  const pack = packAt(places);
  const bowl = sideBowl(places);
  const dealing = phase === 'deal';
  const latest = game.news[game.news.length - 1];
  const swapped = latest?.kind === 'swap';
  const result = phase === 'score' || phase === 'best' || phase === 'over' ? game.results[game.results.length - 1] : undefined;
  const open = phase === 'best' || phase === 'over' ? game.open : null;
  const wins = (id: number) => !!result?.winners.includes(id);
  const acting = game.turn;

  // The cards of a deal are not the same as the ones of the deal before it
  const key = (card: string) => `${game.deal}${card}`;
  // The first card goes to the left of the dealer
  const order = (id: number) => (game.seats.indexOf(id) - game.seats.indexOf(game.dealer) - 1 + game.seats.length) % game.seats.length;
  const waitOf = (id: number, i: number) => {
    if (dealing) return ((i * game.seats.length + order(id)) / (game.seats.length * 5)) * DEAL_MS;
    return swapped ? order(id) * SWAP_MS + i * 60 : 0;
  };
  const enter = dealing ? 'deal' : 'draw';

  const cards: CardSpot[] = [];
  const labels: TableScene['labels'] = {};
  const inTrick = new Set(game.trick.map(({ card }) => card));
  const leading = game.trick.length > 0 ? takerOf(game.trick) : null;

  others.forEach((id, k) => {
    const angle = angles[k]!;
    const shown = open?.[id];
    if (shown) {
      placeHand(shown, view).cards.forEach(({ card }, i) => cards.push({
        key: key(card), face: card, up: true, size: small * 1.12, look: wins(id) ? 'lit' : 'aside', wait: i * OPEN_MS, move: 'open', at: fan(places, angle, i, shown.length, true),
      }));
    } else {
      const backs = game.backs[id] ?? [];
      backs.forEach((back, i) => cards.push({
        key: `${game.deal}b${id}-${back}`, face: null, up: false, size: small, look: acting !== null && acting !== id ? 'aside' : 'plain', wait: waitOf(id, i), enter, move: 'slide', side: i % 2 ? 1 : -1,
        at: fan(places, angle, i, backs.length, false),
      }));
      game.played[id]?.filter(card => !inTrick.has(card)).forEach((card, i) => cards.push({ key: key(card), face: card, up: true, size: small * 0.8, look: 'aside', move: 'slide', at: playedAt(places, angle, i) }));
    }
    // Above the head, so that nothing on the table is covered
    labels[`seat${id}`] = aboveHead(places, angle);
  });

  // The trick: the card that is taking it is bright, and the others are in the shade
  game.trick.forEach(({ by, card }, i) => {
    const at = trickAt(places, angleOf(by));
    cards.push({
      key: key(card), face: card, up: true, size: tall ? 0.44 : 0.54, look: leading === by ? 'plain' : 'aside', enter: 'throw', move: 'throw', side: chance(i + game.deal, 3) > 0 ? 1 : -1,
      ...(by !== myId && { start: { at: fan(places, angleOf(by), 0, 1, false), size: small } }),
      at: { ...at, y: at.y + i * 0.012, roll: chance(card.charCodeAt(0) + card.charCodeAt(1), 2) * 0.18 },
    });
  });

  // The pack, and the small bowl with the cards that have been changed
  const high = Math.ceil(game.pack / PILE);
  for (let i = 0; i < high; i++) {
    cards.push({ key: `pack${i}`, face: null, up: false, size: tall ? 0.42 : 0.5, at: { x: pack.x + chance(i, 4) * 0.02, y: 0.012 + i * 0.02, z: pack.z + chance(i, 5) * 0.02, roll: 0.14 + chance(i, 6) * 0.06 } });
  }
  const given = 52 - game.pack - game.seats.reduce((sum, id) => sum + (game.backs[id]?.length ?? 0) + (game.played[id]?.length ?? 0), 0);
  for (let i = 0; i < Math.min(SEEN, given); i++) {
    const at = { x: bowl.x + chance(i, 1) * 0.3 * bowl.scale, y: (0.16 + i * 0.05) * bowl.scale + 0.03, z: bowl.z + chance(i, 2) * 0.2 * bowl.scale, roll: chance(i, 3) * 2.6 };
    cards.push({ key: `given${game.deal}-${i}`, face: null, up: false, size: 0.76 * bowl.scale, look: 'plain', wait: FALL_MS + i * 40, enter: 'slide', move: 'slide', start: { at, size: 0.004 }, at });
  }

  // The own hand. At the end all the five cards come back to it.
  const back = open ? game.played[myId] ?? [] : [];
  const held = mine ? (back.length > 0 ? back : mine.hand) : [];
  const own = placeHand(held, view, table.bottom);
  own.cards.forEach(({ card, px, py, roll }, near) => {
    const raised = up?.includes(card);
    cards.push({
      key: key(card), face: card, up: true, size: own.w, look: only && up && !raised ? 'dim' : 'plain', enter, move: dealing ? 'deal' : 'slide',
      wait: waitOf(myId, mine!.hand.indexOf(card)), at: { px, py: raised ? py - own.h * RISE : py, roll, near },
    });
  });
  if (mine && back.length === 0) {
    game.played[myId]?.filter(card => !inTrick.has(card)).forEach((card, i) => cards.push({ key: key(card), face: card, up: true, size: small * 0.8, look: 'aside', move: 'slide', at: playedAt(places, 180, i) }));
  }

  const layout = layoutOf(view);
  const free = mine ? handTop(view, table.bottom) : view.h;
  const winner = others.find(wins);
  return {
    others: others.map((id, k) => ({
      who: who(id), angle: angles[k]!, acting: acting === id, aside: acting !== null && acting !== id,
      state: wins(id) ? 'won' : who(id).connected === false ? 'away' : 'in', did: lastDeed(game.news, id),
      feels: phase === 'over' ? 'sad' : game.helped.includes(id) ? 'asleep' : leading === id ? 'glad' : 'plain',
    })),
    cards, stacks: [], markers: { dealer: dealerAt(places, angleOf(game.dealer)) }, labels,
    turn: acting === null ? null : { angle: angleOf(acting), left: 1 },
    still: acting === myId, news: '',
    namesUp: tall ? 0.13 : 0,
    from: { ...pack, y: 0.05 + high * 0.02, roll: 0.14 },
    // The changed cards fly into the bowl, and after a deal everything goes back to the pack
    to: dealing ? { ...pack, y: 0.05 } : { x: bowl.x, y: BOWL.high * bowl.scale, z: bowl.z },
    // A back that is played turns into the card on the table, so it does not fly anywhere
    quiet: !dealing && !swapped,
    gaze: tall && winner !== undefined && !wins(myId) ? angleOf(winner) : null,
    close: phase === 'trick' && (mine?.hand.length ?? 5) <= 1 ? 0.6 : 0,
    lift: layout === 'tall' ? Math.max(0, view.h * 0.7 - free) * 0.55 + view.h * 0.05 : layout === 'low' ? 42 : view.h * 0.03,
    free, party: phase === 'over' && wins(myId),
  };
};

// The cat looks up when a round is won
export const thrillsOf = (game: FiftyTwoView) => game.deal * 10 + game.results.filter(({ winners }) => winners.length > 0).length;
