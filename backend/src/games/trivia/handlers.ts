import type { Namespace } from 'socket.io';
import { parseRoomCode } from '../../utils/validation';
import { addRoomResolvers } from '../../realtime/presence';
import { createChatComposer } from '../../realtime/roomChat';
import { allowJoinAttempt, clearJoinAttempt, TOO_MANY_CODES_MESSAGE } from '../../realtime/joinGuard';
import { allowRoomCreation, TOO_MANY_ROOMS_MESSAGE } from '../../realtime/createGuard';
import type { AuthedSocket } from '../../realtime/socketAuth';
import { TokenBucket } from '../../realtime/tokenBucket';
import { triviaSchemas } from '../../realtime/schemas';
import { logger } from '../../utils/logger';
import type { TriviaClientPayloads } from '../../../../shared/socketEvents';
import {
  MAX_PLAYERS, broadcastRoom, createRoom, currentRound, ensureHost, getAvatar, roomInfo, rooms, sanitizeSettings,
  setNamespace, handOf, type Room,
} from './rooms';
import { connectedPlayers } from '../clock';
import { findSavedRoom } from '../savedRooms';
import { clock } from './clock';
import { chipsDone, dropChip } from './chipPhase';
import { backToLobby, isRunning, pickTopic, startGame, stateOfPhase, stopWaiting, submitAnswer } from './game';
import { answerOpening } from './openingPhase';

// Trivia quiz (the /trivia namespace): socket events from the client. The same engine runs solo games (a room for
// one) and multiplayer. The handlers check permissions and call the functions in game.ts.

// Rate limit per connection (all events together)
const EVENT_BURST = 30;
const EVENTS_PER_SECOND = 15;

export function attachTrivia(namespace: Namespace) {
  setNamespace(namespace);

  addRoomResolvers({
    name: 'Trivia',
    path: (roomCode) => `/trivia/${roomCode}`,
    inGame: (userId) => [...rooms.values()].some(r => isRunning(r) && !!r.players.get(userId)?.sockets.size),
    isInRoom: (userId, roomCode) => !!rooms.get(roomCode)?.players.has(userId),
  });

  namespace.on('connection', (socket: AuthedSocket) => {
    const userId = socket.userId!;
    let currentRoom: Room | null = null;
    const bucket = new TokenBucket(EVENT_BURST, EVENTS_PER_SECOND);
    const composeChat = createChatComposer(socket);

    // Rate limit, schema check (realtime/schemas.ts) and error isolation, as in the other games
    const on = <E extends keyof TriviaClientPayloads>(
      event: E,
      handler: (data: TriviaClientPayloads[E], ack?: (res: unknown) => void) => unknown,
    ) => {
      socket.on(event as string, async (data: unknown, ack?: (res: unknown) => void) => {
        if (!bucket.take()) return;
        const result = triviaSchemas[event].safeParse(data);
        if (!result.success) {
          logger.debug({ event, userId }, 'invalid socket message dropped');
          return;
        }
        try {
          await handler(result.data as TriviaClientPayloads[E], typeof ack === 'function' ? ack : undefined);
        } catch (err) {
          logger.error({ err }, `trivia quiz ${event}`);
          socket.emit('tv:error', { message: 'Server error. Please try again.' });
        }
      });
    };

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
      ensureHost(room);
      broadcastRoom(room);
      // Nobody waits for a player who left
      clock.checkAllReady(room);
      stopWaiting(room);
    };

    on('tv:create', ({ solo }, ack) => {
      if (!allowRoomCreation(userId)) { ack?.({ error: TOO_MANY_ROOMS_MESSAGE }); return; }
      ack?.({ roomCode: createRoom(userId, !!solo).code });
    });

    on('tv:join', async ({ roomCode }) => {
      const reject = (message: string) => socket.emit('tv:joinRejected', { message });
      const code = parseRoomCode(roomCode);
      if (code && !rooms.has(code)) await findSavedRoom('trivia', code);
      const room = code ? rooms.get(code) : undefined;
      const existing = room?.players.get(userId);
      // Against guessing room codes (realtime/joinGuard.ts). A player who is already in the room may always come
      // back.
      if (code && !existing && !allowJoinAttempt(userId, 'trivia', code)) {
        reject(TOO_MANY_CODES_MESSAGE);
        socket.disconnect(true);
        return;
      }
      if (!room) { reject('Room not found. The game may have ended, or the server was updated in the middle of it.'); return; }
      if (!existing) {
        if (room.solo && userId !== room.hostId) { reject('This is another player’s solo game'); return; }
        if (isRunning(room)) { reject('The game is already running. Wait until it ends.'); return; }
        if (room.players.size >= MAX_PLAYERS) { reject('The room is full'); return; }
        clearJoinAttempt(userId, 'trivia', room.code);
      }
      if (currentRoom && currentRoom !== room) leaveCurrent();
      currentRoom = room;
      socket.join(room.code);
      // The place in the room is taken before the database is asked, so that two players cannot take the last one
      const player = existing ?? {
        userId, username: socket.username!, avatarEmoji: null, avatarColor: null, avatarImage: null, sockets: new Set<string>(),
        score: 0, correct: 0, closest: 0, answered: 0, answerMs: 0, streak: 0, boost: 0, secrets: [],
      };
      player.sockets.add(socket.id);
      player.username = socket.username!;
      room.players.set(userId, player);
      room.emptySince = null;
      ensureHost(room);
      Object.assign(player, await getAvatar(userId));
      // The connection may have closed or moved to another room while the avatar was fetched
      if (currentRoom !== room) return;
      socket.emit('tv:state', {
        ...roomInfo(room),
        ...stateOfPhase(room),
        myAnswer: room.phase === 'question' ? currentRound(room)?.answers.get(userId)?.value ?? null : null,
        hand: handOf(room, player),
        chat: room.chat,
        at: Date.now(),
      });
      socket.to(room.code).emit('tv:room', roomInfo(room));
      clock.arrived(room, userId);
    });

    on('tv:leave', () => leaveCurrent());

    // The players compare their clocks with this one, so that the show runs at the same time on every device. It has
    // no content to check, only a question to answer.
    socket.on('tv:time', (ack: unknown) => {
      if (typeof ack === 'function' && bucket.take()) ack(Date.now());
    });

    on('tv:settings', ({ settings }) => {
      const room = currentRoom;
      if (!room || room.hostId !== userId || room.phase !== 'lobby') return;
      room.settings = sanitizeSettings(settings, room.settings);
      broadcastRoom(room);
    });

    on('tv:start', ({ settings }) => {
      const room = currentRoom;
      if (!room || room.hostId !== userId || isRunning(room)) return;
      if (settings) room.settings = sanitizeSettings(settings, room.settings);
      startGame(room);
    });

    on('tv:openingAnswer', ({ value }) => {
      if (currentRoom) answerOpening(currentRoom, userId, value);
    });

    on('tv:chip', (chip) => {
      if (currentRoom) dropChip(currentRoom, userId, chip);
    });

    on('tv:chipsDone', () => {
      if (currentRoom) chipsDone(currentRoom, userId);
    });

    on('tv:pickTopic', ({ topic, boost }) => {
      if (currentRoom) pickTopic(currentRoom, userId, topic, boost);
    });

    on('tv:answer', ({ index, value }) => {
      if (currentRoom) submitAnswer(currentRoom, userId, index, value);
    });

    // Pause: anyone can stop the game; it goes on when everyone present is ready
    on('tv:pause', () => {
      const player = currentRoom?.players.get(userId);
      if (currentRoom && player) clock.pause(currentRoom, player.username);
    });

    on('tv:ready', ({ ready }) => {
      const room = currentRoom;
      if (!room?.paused || !room.players.has(userId)) return;
      if (ready) room.paused.ready.add(userId);
      else room.paused.ready.delete(userId);
      broadcastRoom(room);
      clock.checkAllReady(room);
    });

    on('tv:toLobby', () => {
      const room = currentRoom;
      if (room && room.hostId === userId && room.phase === 'over') backToLobby(room);
    });

    on('chat:send', ({ text, emote }) => {
      const room = currentRoom;
      const player = room?.players.get(userId);
      if (!room || !player) return;
      const message = composeChat(player, { text, emote }, room.chat);
      if (message) namespace.to(room.code).emit('chat:message', message);
    });

    socket.on('disconnect', () => leaveCurrent());
  });
}
