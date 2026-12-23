import type { Namespace } from 'socket.io';
import type { ZodType } from 'zod';
import { getAvatar, NO_AVATAR, type Avatar } from '../db/avatars';
import { allowRoomCreation, TOO_MANY_ROOMS_MESSAGE } from '../realtime/createGuard';
import { allowJoinAttempt, clearJoinAttempt, roomNotFound, TOO_MANY_CODES_MESSAGE } from '../realtime/joinGuard';
import { addRoomResolvers } from '../realtime/presence';
import { createChatComposer } from '../realtime/roomChat';
import { tellTime } from '../realtime/serverTime';
import type { AuthedSocket } from '../realtime/socketAuth';
import { TokenBucket } from '../realtime/tokenBucket';
import type { ChatInput } from '../../../shared/socketEvents';
import type { ChatMessage } from '../utils/chat';
import { logger } from '../utils/logger';
import { parseRoomCode } from '../utils/validation';
import { connectedPlayers, type RoomClock, type RoomWithClock } from './clock';
import { findSavedRoom } from './savedRooms';

// What a connection does in the same way in the flag quiz and in the trivia show: making, joining and leaving a room, the
// settings, the start, the pause and the chat. Each game gives its own rules in a Quiz, and adds its own messages.

// Rate limit per connection (all messages together)
const EVENT_BURST = 30;
const EVENTS_PER_SECOND = 15;

interface QuizPlayer extends Avatar {
  userId: number;
  username: string;
  sockets: Set<string>;
}

interface QuizRoom<Player extends QuizPlayer, Settings> extends RoomWithClock<string> {
  code: string;
  hostId: number;
  solo: boolean;
  phase: string;
  settings: Settings;
  players: Map<number, Player>;
  chat: ChatMessage[];
  emptySince: number | null;
}

// The messages that both games have. In the flag quiz their names start with fq: and in the trivia show with tv:
interface CommonPayloads<Settings> {
  join: { roomCode: string };
  leave: undefined;
  settings: { settings: Partial<Settings> };
  start: { settings?: Partial<Settings> };
  pause: undefined;
  ready: { ready: boolean };
  goOn: undefined;
  toLobby: undefined;
}

export interface Quiz<Payloads, Create, Settings, Player extends QuizPlayer, Room extends QuizRoom<Player, Settings>> {
  kind: 'flags' | 'trivia';
  prefix: 'fq' | 'tv';
  name: string;
  path: string;
  maxPlayers: number;
  schemas: Record<keyof Payloads, ZodType>;
  rooms: Map<string, Room>;
  clock: Pick<RoomClock<Room>, 'arrived' | 'checkAllReady' | 'goOnWithout' | 'pause' | 'setReady'>;
  isRunning: (room: Room) => boolean;
  ensureHost: (room: Room) => void;
  roomInfo: (room: Room) => object;
  broadcastRoom: (room: Room) => void;
  sanitizeSettings: (input: Partial<Settings>, current: Settings) => Settings;
  createRoom: (userId: number, wishes: Create) => Room | Promise<Room>;
  startGame: (room: Room) => void;
  backToLobby: (room: Room) => void;
  // The score and the rest of a player who joins for the first time
  newPlayer: (room: Room) => Omit<Player, keyof QuizPlayer>;
  // What a player who joins or comes back needs to draw the present view, on top of roomInfo
  stateFor: (room: Room, player: Player) => object;
  // Somebody left: go on, if they were the only one waited for
  stopWaiting: (room: Room) => void;
}

type Handler<Data> = (data: Data) => unknown;

export function attachQuiz<Payloads extends { 'chat:send': ChatInput }, Create, Settings, Player extends QuizPlayer, Room extends QuizRoom<Player, Settings>>(
  namespace: Namespace,
  quiz: Quiz<Payloads, Create, Settings, Player, Room>,
  ownMessages: (
    on: <E extends keyof Payloads>(event: E, handler: Handler<Payloads[E]>) => void,
    connection: { userId: number; room: () => Room | null },
  ) => void,
) {
  const { rooms, clock, prefix } = quiz;

  addRoomResolvers({
    name: quiz.name,
    path: (roomCode) => `${quiz.path}/${roomCode}`,
    inGame: (userId) => [...rooms.values()].some(r => quiz.isRunning(r) && !!r.players.get(userId)?.sockets.size),
    isInRoom: (userId, roomCode) => !!rooms.get(roomCode)?.players.has(userId),
  });

  namespace.on('connection', (socket: AuthedSocket) => {
    const userId = socket.userId!;
    let currentRoom: Room | null = null;
    const bucket = new TokenBucket(EVENT_BURST, EVENTS_PER_SECOND);
    const composeChat = createChatComposer(socket);

    // Rate limit, schema check (realtime/schemas.ts) and error isolation, as in the rock-paper-scissors rooms
    const receive = (event: string, handler: (data: unknown, ack?: (res: unknown) => void) => unknown) => {
      socket.on(event, async (data: unknown, ack?: (res: unknown) => void) => {
        if (!bucket.take()) return;
        const result = quiz.schemas[event as keyof Payloads].safeParse(data);
        if (!result.success) {
          logger.debug({ event, userId }, 'invalid socket message dropped');
          // The code comes from the address of the page, and a copied link may have something extra in it
          if (event === `${prefix}:join`) socket.emit(`${prefix}:joinRejected`, { message: roomNotFound(quiz.name) });
          return;
        }
        // The device joins again by itself, but everything else is done by the player
        if (event !== `${prefix}:join`) currentRoom?.away?.delete(userId);
        try {
          await handler(result.data, typeof ack === 'function' ? ack : undefined);
        } catch (err) {
          logger.error({ err }, `${quiz.kind} quiz ${event}`);
          socket.emit(`${prefix}:error`, { message: 'Server error. Please try again.' });
        }
      });
    };
    // The schema has checked that the content has the type of the message
    const on = <E extends keyof Payloads>(event: E, handler: Handler<Payloads[E]>) => receive(event as string, handler as Handler<unknown>);
    const common = <E extends keyof CommonPayloads<Settings>>(event: E, handler: Handler<CommonPayloads<Settings>[E]>) =>
      receive(`${prefix}:${event}`, handler as Handler<unknown>);

    const leaveCurrent = () => {
      const room = currentRoom;
      if (!room) return;
      currentRoom = null;
      socket.leave(room.code);
      const player = room.players.get(userId);
      if (!player) return;
      player.sockets.delete(socket.id);
      if (player.sockets.size > 0) return;
      // A player who leaves from the lobby is gone for good; during a game the score is kept and coming back is
      // possible
      if (room.phase === 'lobby') room.players.delete(userId);
      if (connectedPlayers(room).length === 0) room.emptySince = Date.now();
      quiz.ensureHost(room);
      quiz.broadcastRoom(room);
      // Nobody waits for a player who left
      clock.checkAllReady(room);
      quiz.stopWaiting(room);
    };

    tellTime(socket, `${prefix}:time`, bucket);

    receive(`${prefix}:create`, async (wishes, ack) => {
      if (!allowRoomCreation(userId)) { ack?.({ error: TOO_MANY_ROOMS_MESSAGE }); return; }
      ack?.({ roomCode: (await quiz.createRoom(userId, wishes as Create)).code });
    });

    common('join', async ({ roomCode }) => {
      const reject = (message: string) => socket.emit(`${prefix}:joinRejected`, { message });
      const code = parseRoomCode(roomCode);
      if (code && !rooms.has(code)) await findSavedRoom(quiz.kind, code);
      // Nobody is let in on a connection that closed while the database was asked
      if (!socket.connected) return;
      const room = code ? rooms.get(code) : undefined;
      const existing = room?.players.get(userId);
      // Against guessing room codes (realtime/joinGuard.ts). A player who is already in the room may always come
      // back.
      if (code && !existing && !allowJoinAttempt(userId, quiz.kind, code)) {
        reject(TOO_MANY_CODES_MESSAGE);
        socket.disconnect(true);
        return;
      }
      if (!room) { reject(roomNotFound(quiz.name)); return; }
      if (!existing) {
        if (room.solo && userId !== room.hostId) { reject('This is another player’s solo game'); return; }
        if (quiz.isRunning(room)) { reject('The game is already running. Wait until it ends.'); return; }
        if (room.players.size >= quiz.maxPlayers) { reject('The room is full'); return; }
        clearJoinAttempt(userId, quiz.kind, room.code);
      }
      if (currentRoom && currentRoom !== room) leaveCurrent();
      currentRoom = room;
      socket.join(room.code);
      // The place in the room is taken before the database is asked for the picture: two players cannot take the last one, and
      // a connection that closes meanwhile frees it like any other
      const player = existing ?? {
        userId, username: socket.username!, ...NO_AVATAR, sockets: new Set<string>(), ...quiz.newPlayer(room),
      } as Player;
      player.sockets.add(socket.id);
      player.username = socket.username!;
      room.players.set(userId, player);
      room.emptySince = null;
      quiz.ensureHost(room);
      Object.assign(player, await getAvatar(userId));
      // The connection may have closed or moved to another room while the picture was fetched
      if (currentRoom !== room) return;
      socket.emit(`${prefix}:state`, { ...quiz.roomInfo(room), ...quiz.stateFor(room, player), chat: room.chat, at: Date.now() });
      socket.to(room.code).emit(`${prefix}:room`, quiz.roomInfo(room));
      clock.arrived(room, userId);
    });

    common('leave', () => leaveCurrent());
    socket.on('disconnect', () => leaveCurrent());

    common('settings', ({ settings }) => {
      const room = currentRoom;
      if (!room || room.hostId !== userId || room.phase !== 'lobby') return;
      room.settings = quiz.sanitizeSettings(settings, room.settings);
      quiz.broadcastRoom(room);
    });

    common('start', ({ settings }) => {
      const room = currentRoom;
      if (!room || room.hostId !== userId || quiz.isRunning(room)) return;
      if (settings) room.settings = quiz.sanitizeSettings(settings, room.settings);
      quiz.startGame(room);
    });

    common('toLobby', () => {
      const room = currentRoom;
      if (room && room.hostId === userId && room.phase === 'over') quiz.backToLobby(room);
    });

    // Pause: anyone can stop the game; it goes on when everyone present is ready
    common('pause', () => {
      const player = currentRoom?.players.get(userId);
      if (currentRoom && player) clock.pause(currentRoom, player.username);
    });

    common('ready', ({ ready }) => {
      if (currentRoom) clock.setReady(currentRoom, userId, ready);
    });

    common('goOn', () => {
      if (currentRoom) clock.goOnWithout(currentRoom, userId);
    });

    on('chat:send', ({ text, emote }) => {
      const room = currentRoom;
      const player = room?.players.get(userId);
      if (!room || !player) return;
      const message = composeChat(player, { text, emote }, room.chat);
      if (message) namespace.to(room.code).emit('chat:message', message);
    });

    ownMessages(on, { userId, room: () => currentRoom });
  });
}
