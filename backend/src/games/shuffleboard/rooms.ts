import type { Namespace } from 'socket.io';
import type { Avatar } from '../../db/avatars';
import type { ShuffleboardPlayKind } from '../../usage/counters';
import type { ChatMessage } from '../../utils/chat';
import { generateRoomCode } from '../../utils/roomCode';
import {
  BOT_LEVELS, SHUFFLEBOARD_PLAYERS, TARGETS, type ShuffleboardResult, type ShuffleboardSettings, type TableState, type Tally, type Team, type TurnClock,
} from '../../../../shared/shuffleboard';
import { connectedPlayers, type RoomWithClock } from '../clock';
import { keepRooms } from '../savedRooms';
import { clock } from './clock';

export const MAX_PLAYERS = SHUFFLEBOARD_PLAYERS;

// Shuffleboard: the state of a room in memory, and what is sent to the players

export interface Player extends Avatar {
  userId: number;
  username: string;
  sockets: Set<string>;
  // How many throws the device of the player has shown to the end
  shown: number;
  // How many turns in a row Otto has thrown for the player
  missed: number;
}

// startClock = the device of the player has had time to show the last throw, timeUp = the turn is over
export type Step = 'startClock' | 'timeUp';

export interface Room extends RoomWithClock<Step> {
  code: string;
  hostId: number;
  solo: boolean;
  settings: ShuffleboardSettings;
  phase: 'lobby' | 'playing' | 'over';
  players: Map<number, Player>;
  // Who plays on each side in this game. Null = Otto.
  teams: [number, number | null];
  table: TableState;
  tally: [Tally, Tally];
  // The clock of the turn, when it is running
  turn: { startedAt: number; timeMs: number } | null;
  // Otto is choosing the throw with this number
  thinking: number | null;
  chat: ChatMessage[];
  lastOver: ShuffleboardResult | null;
  emptySince: number | null;
  // Who the game was started with, for the anonymous usage totals (usage/counters.ts)
  playKind?: ShuffleboardPlayKind;
}

const EMPTY_ROOM_TTL_MS = 2 * 60 * 1000;

export const rooms = new Map<string, Room>();
let ns: Namespace | null = null;

export function setNamespace(namespace: Namespace) {
  ns = namespace;
}

// Every message tells when it was sent, so that a device that gets it late knows how much of the time is left
export function roomEmit(room: Room, event: string, data?: object | null) {
  ns?.to(room.code).emit(event, { ...data, at: Date.now() });
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) destroyRoom(room);
  }
}, 60 * 1000).unref();

export function destroyRoom(room: Room) {
  clearTimeout(room.timer);
  rooms.delete(room.code);
}

// Only values from the allowed lists are accepted; anything else is ignored
export function sanitizeSettings(input: Partial<ShuffleboardSettings>, current: ShuffleboardSettings): ShuffleboardSettings {
  return {
    target: TARGETS.includes(input.target as number) ? input.target! : current.target,
    level: BOT_LEVELS.includes(input.level!) ? input.level! : current.level,
  };
}

export function roomInfo(room: Room) {
  return {
    roomCode: room.code,
    hostId: room.hostId,
    solo: room.solo,
    phase: room.phase,
    settings: room.settings,
    teams: room.teams,
    players: [...room.players.values()].map(p => ({
      userId: p.userId,
      username: p.username,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      avatarImage: p.avatarImage,
      connected: p.sockets.size > 0,
    })),
    paused: clock.pauseInfo(room),
  };
}

export function broadcastRoom(room: Room) {
  roomEmit(room, 'sb:room', roomInfo(room));
}

// The clock of the turn as the players see it. It stands still during a pause.
export function publicTurn(room: Room): TurnClock | null {
  if (!room.turn) return null;
  const { startedAt, timeMs } = room.turn;
  return { index: room.table.index, timeMs, remainingMs: Math.max(0, timeMs - ((room.paused?.at ?? Date.now()) - startedAt)) };
}

// The throws of a room are numbered from one game to the next, so that a late message never belongs to a wrong game
export const newTable = (first: Team, index: number): TableState => ({ index, round: 1, first, team: first, stones: [], score: [0, 0] });
const newTally = (): Tally => ({ best: 0, knocked: 0, hangers: 0 });
export const newTallies = (): [Tally, Tally] => [newTally(), newTally()];

// Over a restart of the server
keepRooms('shuffleboard', {
  version: 1,
  freeze: () => {
    const frozen = [...rooms.values()].filter(room => connectedPlayers(room).length > 0).map(room => ({ code: room.code, state: clock.freeze(room) }));
    rooms.clear();
    return frozen;
  },
  revive: (room: Room) => {
    room.emptySince = Date.now();
    room.thinking = null;
    rooms.set(room.code, room);
    clock.wait(room);
  },
});

export function ensureHost(room: Room) {
  // After a restart the host is still expected back
  if (room.players.get(room.hostId)?.sockets.size || room.expected?.has(room.hostId)) return;
  const next = connectedPlayers(room)[0];
  if (next) room.hostId = next.userId;
}

export function createRoom(hostId: number, solo: boolean): Room {
  let code = generateRoomCode();
  while (rooms.has(code)) code = generateRoomCode();
  const room: Room = {
    code, hostId, solo, settings: { target: TARGETS[0]!, level: 'easy' }, phase: 'lobby', players: new Map(), teams: [hostId, null],
    table: newTable(0, -1), tally: newTallies(), turn: null, thinking: null, chat: [], lastOver: null, emptySince: Date.now(), scheduled: null, paused: null,
  };
  rooms.set(code, room);
  return room;
}
