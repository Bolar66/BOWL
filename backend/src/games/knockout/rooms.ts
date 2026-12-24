import type { Namespace } from 'socket.io';
import type { Avatar } from '../../db/avatars';
import type { ChatMessage } from '../../utils/chat';
import { generateRoomCode } from '../../utils/roomCode';
import {
  DEFAULT_KNOCKOUT, KNOCKOUT_PLAYERS, KNOCKOUT_WINS,
  type Bracket, type GuessTally, type KnockoutPhase, type KnockoutSettings, type KnockoutView, type MatchResult, type Shown, type Side,
} from '../../../../shared/knockout';
import { connectedPlayers, type RoomWithClock } from '../clock';
import { getRoom as getTable } from '../kpsl/rooms';
import { keepRooms } from '../savedRooms';
import { clock } from './clock';

export const MAX_PLAYERS = KNOCKOUT_PLAYERS.max;

// Knockout: the state of a room in memory, and what is sent to the players

export interface Player extends Avatar {
  userId: number;
  username: string;
  sockets: Set<string>;
}
// Bots have a negative number, as in the other rooms of rock-paper-scissors
interface Bot { userId: number; username: string }

export type Step = 'nextMatch' | 'nextRound' | 'timeUp';

export interface Room extends RoomWithClock<Step> {
  code: string;
  hostId: number;
  // Every cup can have friends in it
  solo: false;
  settings: KnockoutSettings;
  phase: KnockoutPhase;
  players: Map<number, Player>;
  bots: Bot[];
  bracket: Bracket;
  results: Record<number, MatchResult>;
  // The match that is played now or next, and the state of its round
  match: number | null;
  score: [number, number];
  round: number;
  picks: [string | null, string | null];
  // How many rounds in a row nobody has picked anything
  idle: number;
  shown: Shown | null;
  guesses: Map<number, Side>;
  tally: Record<number, GuessTally>;
  // When the present phase ends, and how long it lasts
  ends: { at: number; totalMs: number } | null;
  // The step that came when nobody was here. It is taken when somebody comes back.
  held: Step | null;
  // Cups won in this room
  cups: Record<number, number>;
  chat: ChatMessage[];
  emptySince: number | null;
}

const EMPTY_ROOM_TTL_MS = 2 * 60 * 1000;

export const rooms = new Map<string, Room>();
let ns: Namespace | null = null;

export function setNamespace(namespace: Namespace) {
  ns = namespace;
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

export function sanitizeSettings(input: Partial<KnockoutSettings>, current: KnockoutSettings): KnockoutSettings {
  return {
    mode: input.mode ?? current.mode,
    wins: KNOCKOUT_WINS.includes(input.wins as number) ? input.wins! : current.wins,
  };
}

// The picks and the guesses stay here until everybody may see them (shared/knockout.ts)
function publicCup(room: Room): KnockoutView {
  const { bracket, results, match, score, round, picks, shown, guesses, tally, ends } = room;
  const open = room.phase !== 'break';
  return {
    bracket, results, match, score, round, shown, tally,
    picked: [picks[0] !== null, picks[1] !== null],
    guessed: [...guesses.keys()],
    guesses: open ? Object.fromEntries(guesses) : null,
    clock: ends && { totalMs: ends.totalMs, remainingMs: Math.max(0, ends.at - (room.paused?.at ?? Date.now())) },
  };
}

export function roomInfo(room: Room) {
  return {
    roomCode: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: room.settings,
    players: [
      ...[...room.players.values()].map(p => ({
        userId: p.userId,
        username: p.username,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        avatarImage: p.avatarImage,
        isBot: false,
        connected: p.sockets.size > 0,
      })),
      ...room.bots.map(b => ({ ...b, isBot: true, connected: true })),
    ],
    cups: room.cups,
    cup: publicCup(room),
    paused: clock.pauseInfo(room),
  };
}

// The whole room is told at every change. It is small, and a device that missed something is right again with the next one.
export function broadcastRoom(room: Room) {
  ns?.to(room.code).emit('ko:room', { ...roomInfo(room), at: Date.now() });
}

// Over a restart of the server
keepRooms('knockout', {
  version: 1,
  freeze: () => {
    const frozen = [...rooms.values()].filter(room => connectedPlayers(room).length > 0).map(room => ({ code: room.code, state: clock.freeze(room) }));
    rooms.clear();
    return frozen;
  },
  revive: (room: Room) => {
    room.emptySince = Date.now();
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

export const nothingDrawn = () => ({
  bracket: [], results: {}, match: null, score: [0, 0], round: 0, picks: [null, null], idle: 0, shown: null, tally: {}, ends: null, held: null,
}) satisfies Partial<Room>;

export function createRoom(hostId: number): Room {
  // The code is typed in the same field as the code of a table of rock-paper-scissors, so it must not be the code of one
  let code = generateRoomCode();
  while (rooms.has(code) || getTable(code)) code = generateRoomCode();
  const room: Room = {
    code, hostId, solo: false, settings: { ...DEFAULT_KNOCKOUT }, phase: 'lobby', players: new Map(), bots: [], ...nothingDrawn(),
    guesses: new Map(), cups: {}, chat: [], emptySince: Date.now(), scheduled: null, paused: null,
  };
  rooms.set(code, room);
  return room;
}

// ---------- Bots ----------
const BOT_NAMES = ['Robo-Ron', 'Bit-Betty', 'Sue-3000', 'Turbo-Ted', 'Gizmo-Gail', 'Chip-Chuck', 'Nano-Nell', 'Byte-Bob'];
const headcount = (room: Room) => room.players.size + room.bots.length;

export function addBot(room: Room) {
  if (headcount(room) >= MAX_PLAYERS) return;
  const number = BOT_NAMES.findIndex((_, i) => !room.bots.some(b => b.userId === -1 - i));
  room.bots.push({ userId: -1 - number, username: BOT_NAMES[number]! });
}

// A person who comes in takes the place of a bot, when the room is full
export function makeRoomForPeople(room: Room) {
  while (headcount(room) > MAX_PLAYERS && room.bots.length > 0) room.bots.pop();
}
