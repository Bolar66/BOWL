import {
  DEFAULT_LAST_CARD, LAST_CARD_PLAYERS, LAST_CARD_TARGETS,
  type LastCardPhase, type LastCardSettings, type LastCardView, type OwnCards,
} from '../../../../shared/lastCard';
import { clockOf, createCardRooms, isHelped, type CardPlayer, type CardRoom } from '../cardRooms';
import { clock } from './clock';
import { inTurn, type Table } from './table';

export const MAX_PLAYERS = LAST_CARD_PLAYERS.max;

// Last Card: the state of a room in memory, and what is sent to the players. What the card games have in common is in
// cardRooms.ts.

export type Player = CardPlayer;

// open = the cards have been dealt, act = a bot plays or the time of a player is over, notice = a bot sees that somebody did
// not say "Last card!"
export type Step = 'open' | 'act' | 'notice' | 'nextRound';

export interface Room extends CardRoom<Step, LastCardPhase, LastCardSettings> {
  // The cards of the present round. Only this server knows them all.
  table: Table | null;
  round: number;
  scores: Record<number, number>;
  won: Record<number, number>;
  // The bot that has noticed something
  noticer: number | null;
}

export function sanitizeSettings(input: Partial<LastCardSettings>, current: LastCardSettings): LastCardSettings {
  return {
    target: LAST_CARD_TARGETS.includes(input.target as number) ? input.target! : current.target,
    stacking: input.stacking ?? current.stacking,
    together: input.together ?? current.together,
    untilFits: input.untilFits ?? current.untilFits,
  };
}

// The bowl can have a hundred cards, and a device draws only the ones on the top
const BOWL_SHOWN = 6;

// What everybody may know. The hands, the pile and whether a +4 was a bluff stay here.
function view(room: Room): LastCardView | null {
  const { table } = room;
  if (!table) return null;
  const playing = room.phase === 'play';
  return {
    seats: table.seats,
    cards: Object.fromEntries(table.seats.map(id => [id, table.hands[id]!.length])),
    bowl: table.bowl.slice(-BOWL_SHOWN),
    colour: table.colour,
    direction: table.direction,
    turn: playing ? inTurn(table) : null,
    stack: table.stack,
    doubted: playing ? table.doubt?.of ?? null : null,
    // Somebody who has called it before throwing the second to last card may still change their mind
    said: table.said.filter(id => table.hands[id]!.length === 1),
    forgot: table.forgot,
    pile: table.pile.length,
    news: table.news,
    round: room.round,
    scores: room.scores,
    won: room.won,
    result: table.result,
    helped: table.seats.filter(id => isHelped(room, id)),
    clock: clockOf(room),
  };
}

function own({ table }: Room, userId: number): OwnCards | null {
  const hand = table?.hands[userId];
  if (!table || !hand) return null;
  return { hand, drawn: inTurn(table) === userId ? table.drawn : null, said: table.said.includes(userId) };
}

export const nothingDealt = () => ({ table: null, round: 0, scores: {}, won: {}, ends: null, noticer: null, held: null }) satisfies Partial<Room>;

export const {
  rooms, destroyRoom, roomInfo, broadcastRoom, ensureHost, addBot, makeRoomInLobby, forgetAbsentPlayers, createRoom, ownCards, setNamespace,
} = createCardRooms<Room, LastCardView | null, OwnCards | null>({
  name: 'lastCard', prefix: 'lc', maxPlayers: MAX_PLAYERS, clock, view, own,
  fresh: () => ({ ...nothingDealt(), settings: { ...DEFAULT_LAST_CARD }, phase: 'lobby' }),
});
