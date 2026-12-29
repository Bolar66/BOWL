import { FIFTY_TWO_PLAYERS, type FiftyTwoPhase, type FiftyTwoSettings, type FiftyTwoView, type OwnHand } from '../../../../shared/fiftyTwo';
import { clockOf, createCardRooms, isHelped, type CardPlayer, type CardRoom } from '../cardRooms';
import { clock } from './clock';
import { allAsked, bestTold, inTurn, isFull, type Table } from './table';

export const MAX_PLAYERS = FIFTY_TWO_PLAYERS.max;

// 52: the state of a room in memory, and what is sent to the players. What the card games have in common is in cardRooms.ts.

export type Player = CardPlayer;

// swap = the cards have been dealt and everybody chooses the ones to change, change = everybody has chosen, act = a bot plays or
// the time of a player is over, say = the players compare their hands, take = a trick is full, best = the open hands are
// compared, next = the next round, or the next deal
export type Step = 'swap' | 'change' | 'act' | 'say' | 'take' | 'best' | 'next';

export interface Room extends CardRoom<Step, FiftyTwoPhase, FiftyTwoSettings> {
  // The cards of the present deal. Only this server knows them all.
  table: Table | null;
  scores: Record<number, number>;
  // Over the whole game, for the statistics: the rounds that each player has won
  won: Record<number, { hands: number; tricks: number; best: number }>;
}

const turnOf = ({ phase, table }: Room) =>
  ((phase === 'call' && !allAsked(table!)) || (phase === 'trick' && !isFull(table!)) ? inTurn(table!) : null);

// What everybody may know. The hands and the pack stay here, and so does who was silent on purpose.
function view(room: Room): FiftyTwoView | null {
  const { table } = room;
  if (!table) return null;
  const { seats } = table;
  return {
    seats,
    dealer: seats[table.dealer]!,
    deal: table.deal,
    round: table.round,
    backs: table.backs,
    pack: table.pack.length,
    ready: seats.filter(id => table.chosen[id]),
    swapped: table.swapped,
    said: table.said,
    told: bestTold(table),
    turn: turnOf(room),
    trick: table.trick,
    played: table.played,
    open: table.open,
    news: table.news,
    results: table.results,
    scores: room.scores,
    helped: seats.filter(id => isHelped(room, id)),
    clock: clockOf(room),
  };
}

function own({ table }: Room, userId: number): OwnHand | null {
  const hand = table?.hands[userId];
  return hand ? { hand, swap: table!.chosen[userId] ?? null } : null;
}

export const nothingDealt = () => ({ table: null, scores: {}, won: {}, ends: null, held: null }) satisfies Partial<Room>;

export const {
  rooms, roomInfo, broadcastRoom, ensureHost, addBot, makeRoomForPeople, forgetAbsentPlayers, createRoom, ownCards, setNamespace,
} = createCardRooms<Room, FiftyTwoView | null, OwnHand | null>({
  name: 'fiftyTwo', prefix: 'ft', maxPlayers: MAX_PLAYERS, clock, view, own,
  fresh: () => ({ ...nothingDealt(), settings: {}, phase: 'lobby' }),
});
