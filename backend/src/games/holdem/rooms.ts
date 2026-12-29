import {
  DEFAULT_HOLDEM, HOLDEM_GAMES, HOLDEM_PLAYERS, levelOf, TABLE_HANDS, type HoldemPhase, type HoldemSettings, type HoldemView, type OwnCards,
} from '../../../../shared/holdem';
import { clockOf, createCardRooms, isHelped, type CardPlayer, type CardRoom } from '../cardRooms';
import { clock } from './clock';
import { optionsOf, potsOf, scoresOf, stillIn, type Table } from './table';

export const MAX_PLAYERS = HOLDEM_PLAYERS.max;

// Texas hold'em: the state of a room in memory, and what is sent to the players. What the card games have in common is in
// cardRooms.ts.

export type Player = CardPlayer;

// begin = the cards have been dealt, act = a bot decides or the time of a player is over, board = the next shared cards or the
// showdown, pay = the pots are given, next = the next hand
export type Step = 'begin' | 'act' | 'board' | 'pay' | 'next';

export interface Room extends CardRoom<Step, HoldemPhase, HoldemSettings> {
  // The cards of the present hand. Only this server knows them all.
  table: Table | null;
  // Over the whole game, for the statistics
  won: Record<number, { hands: number; most: number }>;
}

export function sanitizeSettings(input: Partial<HoldemSettings>, current: HoldemSettings): HoldemSettings {
  return {
    game: HOLDEM_GAMES.includes(input.game!) ? input.game! : current.game,
    hands: TABLE_HANDS.includes(input.hands!) ? input.hands! : current.hands,
  };
}

// What everybody may know. The hands and the rest of the pack stay here, and so do the cards that the loser of a showdown did
// not show.
function view(room: Room): HoldemView | null {
  const { table } = room;
  if (!table) return null;
  const { seats } = table;
  return {
    seats,
    hand: table.hand,
    of: table.game === 'table' ? room.settings.hands : null,
    level: levelOf(table.game, table.hand),
    blinds: table.blinds,
    button: seats[table.button]!,
    small: table.dealt.includes(seats[table.small]!) ? seats[table.small]! : null,
    big: seats[table.big]!,
    chips: table.chips,
    bets: table.bets,
    pots: potsOf(table),
    dealt: table.dealt,
    in: stillIn(table),
    shared: table.shared,
    turn: room.phase === 'bet' ? table.turn : null,
    raised: table.raised,
    said: table.said,
    open: table.open,
    wins: table.wins,
    out: table.out,
    stacks: table.stacks,
    scores: scoresOf(table),
    news: table.news,
    helped: seats.filter(id => isHelped(room, id) && !(id in table.out)),
    clock: clockOf(room),
  };
}

function own({ table, phase }: Room, userId: number): OwnCards | null {
  if (!table?.seats.includes(userId)) return null;
  return { cards: table.cards[userId] ?? [], can: phase === 'bet' ? optionsOf(table, userId) : null };
}

export const nothingDealt = () => ({ table: null, won: {}, ends: null, held: null }) satisfies Partial<Room>;

export const {
  rooms, roomInfo, broadcastRoom, ensureHost, addBot, makeRoomForPeople, forgetAbsentPlayers, createRoom, ownCards, setNamespace,
} = createCardRooms<Room, HoldemView | null, OwnCards | null>({
  name: 'holdem', prefix: 'he', maxPlayers: MAX_PLAYERS, clock, view, own,
  fresh: () => ({ ...nothingDealt(), settings: { ...DEFAULT_HOLDEM }, phase: 'lobby' }),
});
