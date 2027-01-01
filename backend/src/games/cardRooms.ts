import type { Namespace } from 'socket.io';
import type { Avatar } from '../db/avatars';
import type { CardPlayKind } from '../usage/counters';
import type { ChatMessage } from '../utils/chat';
import { generateRoomCode } from '../utils/roomCode';
import { BOT_NAMES } from './botNames';
import { connectedPlayers, type createClock, type RoomWithClock } from './clock';
import { keepRooms, type GameName } from './savedRooms';

// What the rooms of the card games have in common: the players and the bots around the table, who plays by themself, and what
// is sent to whom. Each game has its own cards and rules.

export interface CardPlayer extends Avatar {
  userId: number;
  username: string;
  sockets: Set<string>;
  // How many turns in a row the time of the player has run out
  missed: number;
}
interface Bot { userId: number; username: string }

export interface CardRoom<Step extends string = string, Phase extends string = string, Settings = object> extends RoomWithClock<Step> {
  code: string;
  hostId: number;
  solo: boolean;
  settings: Settings;
  phase: Phase;
  players: Map<number, CardPlayer>;
  bots: Bot[];
  // When the present turn or phase ends, and how long it lasts. Null when a bot is thinking.
  ends: { at: number; totalMs: number } | null;
  // The step that came when nobody was here. It is taken when somebody comes back.
  held: Step | null;
  // Games won in this room
  wins: Record<number, number>;
  playKind: CardPlayKind;
  chat: ChatMessage[];
  emptySince: number | null;
}

const EMPTY_ROOM_TTL_MS = 2 * 60 * 1000;

// The game plays the cards of somebody who has left, or who has let the time run out twice in a row
const MISSED = 2;
export const isBot = (userId: number) => userId < 0;
export function isHelped(room: Pick<CardRoom, 'players'>, userId: number): boolean {
  if (isBot(userId)) return false;
  const player = room.players.get(userId);
  return !player || player.sockets.size === 0 || player.missed >= MISSED;
}
// Nobody is waited for: a bot, or a player whose cards the game plays
export const playsAlone = (room: Pick<CardRoom, 'players'>, userId: number) => isBot(userId) || isHelped(room, userId);

// What is left of the present turn, for the view of a game
export const clockOf = ({ ends, paused }: Pick<CardRoom, 'ends' | 'paused'>) =>
  ends && { totalMs: ends.totalMs, remainingMs: Math.max(0, ends.at - (paused?.at ?? Date.now())) };

// A game against bots begins with this many of them
const SOLO_BOTS = 3;

type PauseInfo = ReturnType<ReturnType<typeof createClock>['pauseInfo']>;
interface CardGame<Room extends CardRoom, View, Own> {
  name: GameName;
  prefix: string;
  maxPlayers: number;
  clock: { freeze: (room: Room) => object; wait: (room: Room) => void; pauseInfo: (room: Room) => PauseInfo };
  // The parts of a new room that belong to the game
  fresh: () => Omit<Room, Exclude<keyof CardRoom, 'settings' | 'phase'>>;
  // What everybody may know of the table, and what only the player does
  view: (room: Room) => View;
  own: (room: Room, userId: number) => Own;
}

export function createCardRooms<Room extends CardRoom, View, Own>({ name, prefix, maxPlayers, clock, fresh, view, own }: CardGame<Room, View, Own>) {
  const rooms = new Map<string, Room>();
  let ns: Namespace | null = null;

  function destroyRoom(room: Room) {
    clearTimeout(room.timer);
    rooms.delete(room.code);
  }
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS) destroyRoom(room);
    }
  }, 60 * 1000).unref();

  // Over a restart of the server
  keepRooms(name, {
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

  const roomInfo = (room: Room) => ({
    roomCode: room.code,
    hostId: room.hostId,
    solo: room.solo,
    phase: room.phase as Room['phase'],
    settings: room.settings as Room['settings'],
    players: [
      ...[...room.players.values()].map(p => ({
        userId: p.userId,
        username: p.username,
        avatarEmoji: p.avatarEmoji,
        avatarColor: p.avatarColor,
        avatarImage: p.avatarImage,
        puppet: p.puppet,
        isBot: false,
        connected: p.sockets.size > 0,
      })),
      ...room.bots.map(b => ({ ...b, isBot: true, connected: true })),
    ],
    wins: room.wins,
    game: view(room),
    paused: clock.pauseInfo(room),
  });

  // Everybody is told the whole table at every change, and in the same message their own cards. So a device never has a hand
  // and a table from different moments.
  function broadcastRoom(room: Room) {
    const info = { ...roomInfo(room), at: Date.now() };
    for (const player of connectedPlayers(room)) ns?.to([...player.sockets]).emit(`${prefix}:room`, { ...info, mine: own(room, player.userId) });
  }

  function ensureHost(room: Room) {
    // After a restart the host is still expected back
    if (room.players.get(room.hostId)?.sockets.size || room.expected?.has(room.hostId)) return;
    const next = connectedPlayers(room)[0];
    if (next) room.hostId = next.userId;
  }

  // ---------- Bots ----------
  const headcount = (room: Room) => room.players.size + room.bots.length;
  function addBot(room: Room) {
    if (headcount(room) >= maxPlayers) return;
    const number = BOT_NAMES.findIndex((_, i) => !room.bots.some(b => b.userId === -1 - i));
    room.bots.push({ userId: -1 - number, username: BOT_NAMES[number]! });
  }
  // A person who comes in takes the place of a bot, when the room is full
  function makeRoomForPeople(room: Room) {
    while (headcount(room) > maxPlayers && room.bots.length > 0) room.bots.pop();
  }
  // Only the lobby makes room at once. The results still tell of the bots that played, so there it waits for the next game.
  function makeRoomInLobby(room: Room) {
    if (room.phase !== 'lobby') return;
    const bots = room.bots.length;
    makeRoomForPeople(room);
    if (room.bots.length < bots) broadcastRoom(room);
  }
  // Players who left during a game are not carried over to the next one
  function forgetAbsentPlayers(room: Room) {
    for (const p of [...room.players.values()]) if (p.sockets.size === 0) room.players.delete(p.userId);
    makeRoomForPeople(room);
  }

  function createRoom(hostId: number, solo: boolean): Room {
    let code = generateRoomCode();
    while (rooms.has(code)) code = generateRoomCode();
    const common: Omit<CardRoom, 'settings' | 'phase'> = {
      code, hostId, solo, players: new Map(), bots: [], ends: null, held: null, wins: {}, playKind: 'bots', chat: [], emptySince: Date.now(), scheduled: null, paused: null,
    };
    const room = { ...common, ...fresh() } as unknown as Room;
    if (solo) for (let i = 0; i < SOLO_BOTS; i++) addBot(room);
    rooms.set(code, room);
    return room;
  }

  return {
    rooms, destroyRoom, roomInfo, broadcastRoom, ensureHost, addBot, makeRoomInLobby, forgetAbsentPlayers, createRoom,
    ownCards: own,
    setNamespace(namespace: Namespace) { ns = namespace; },
  };
}
