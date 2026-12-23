import type { Namespace } from 'socket.io';
import { getAvatar, NO_AVATAR } from '../../db/avatars';
import { parseRoomCode } from '../../utils/validation';
import { addRoomResolvers } from '../../realtime/presence';
import { createChatComposer } from '../../realtime/roomChat';
import { allowJoinAttempt, clearJoinAttempt, TOO_MANY_CODES_MESSAGE } from '../../realtime/joinGuard';
import { allowRoomCreation, TOO_MANY_ROOMS_MESSAGE } from '../../realtime/createGuard';
import type { AuthedSocket } from '../../realtime/socketAuth';
import { tellTime } from '../../realtime/serverTime';
import { TokenBucket } from '../../realtime/tokenBucket';
import { fiftyFiftyHint, letterHint } from './quiz';
import {
  isQuizLevel, MAX_PLAYERS, MAX_PRACTICE, VALID_CODES, broadcastRoom, createRoom, ensureHost, isRunning,
  playerSockets, publicQuestion, roomInfo, rooms, sanitizeSettings, setNamespace, type Room,
} from './rooms';
import { connectedPlayers } from '../clock';
import { findSavedRoom } from '../savedRooms';
import { clock } from './clock';
import { backToLobby, startGame, submitAnswer } from './game';
import { logger } from '../../utils/logger';
import { flagSchemas } from '../../realtime/schemas';
import type { FlagClientPayloads } from '../../../../shared/socketEvents';

// Flag quiz (the /flags namespace): socket events from the client. The same engine runs solo games (a room
// for one) and multiplayer. The handlers check permissions and call the functions in game.ts.

// Rate limit per connection (all events together)
const EVENT_BURST = 30;
const EVENTS_PER_SECOND = 15;

export function attachFlagQuiz(namespace: Namespace) {
  setNamespace(namespace);

  addRoomResolvers({
    name: 'Flag Quiz',
    path: (roomCode) => `/flag-quiz/${roomCode}`,
    inGame: (userId) => [...rooms.values()].some(r => isRunning(r) && !!r.players.get(userId)?.sockets.size),
    isInRoom: (userId, roomCode) => !!rooms.get(roomCode)?.players.has(userId),
  });

  namespace.on('connection', (socket: AuthedSocket) => {
    const userId = socket.userId!;
    let currentRoom: Room | null = null;
    const bucket = new TokenBucket(EVENT_BURST, EVENTS_PER_SECOND);
    const composeChat = createChatComposer(socket);

    // Rate limit, schema check (realtime/schemas.ts) and error isolation, as in the rock-paper-scissors rooms
    const on = <E extends keyof FlagClientPayloads>(
      event: E,
      handler: (data: FlagClientPayloads[E], ack?: (res: unknown) => void) => unknown,
    ) => {
      socket.on(event as string, async (data: unknown, ack?: (res: unknown) => void) => {
        if (!bucket.take()) return;
        const result = flagSchemas[event].safeParse(data);
        if (!result.success) {
          logger.debug({ event, userId }, 'invalid socket message dropped');
          return;
        }
        const payload = result.data as FlagClientPayloads[E];
        // The device joins again by itself, but everything else is done by the player
        if (event !== 'fq:join') currentRoom?.away?.delete(userId);
        try {
          await handler(payload, typeof ack === 'function' ? ack : undefined);
        } catch (err) {
          logger.error({ err }, `flag quiz ${event}`);
          socket.emit('fq:error', { message: 'Server error. Please try again.' });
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
      // A player who leaves from the lobby is gone for good; during a game the score is kept and coming back
      // is possible
      if (room.phase === 'lobby') room.players.delete(userId);
      if (connectedPlayers(room).length === 0) room.emptySince = Date.now();
      ensureHost(room);
      broadcastRoom(room);
      clock.checkAllReady(room);
      // If the player who left was the only one being waited for, reveal at once
      if (room.phase === 'question' && !room.paused && connectedPlayers(room).length > 0
        && connectedPlayers(room).every(p => room.answers.has(p.userId))) {
        clock.schedule(room, 'revealQuestion', 300);
      }
    };

    tellTime(socket, 'fq:time', bucket);

    on('fq:create', async ({ solo, level, practice }, ack) => {
      if (!allowRoomCreation(userId)) { ack?.({ error: TOO_MANY_ROOMS_MESSAGE }); return; }
      // Practice on missed flags: only known flags, no duplicates
      const codes = Array.isArray(practice)
        ? [...new Set(practice.filter((c: unknown) => typeof c === 'string' && VALID_CODES.has(c)))].slice(0, MAX_PRACTICE) as string[]
        : null;
      const room = await createRoom(userId, !!solo || !!codes?.length, isQuizLevel(level) ? level : 'tourist', codes?.length ? codes : null);
      ack?.({ roomCode: room.code });
    });

    on('fq:join', async ({ roomCode }) => {
      const code = parseRoomCode(roomCode);
      if (code && !rooms.has(code)) await findSavedRoom('flags', code);
      // Nobody is let in on a connection that closed while the database was asked
      if (!socket.connected) return;
      const room = code ? rooms.get(code) : undefined;
      const existing = room?.players.get(userId);
      // Against guessing room codes (realtime/joinGuard.ts). A player who is already in the room may always come
      // back.
      if (code && !existing && !allowJoinAttempt(userId, 'flags', code)) {
        socket.emit('fq:joinRejected', { message: TOO_MANY_CODES_MESSAGE });
        socket.disconnect(true);
        return;
      }
      if (!room) { socket.emit('fq:joinRejected', { message: 'Room not found. The game may have ended, or the server was updated in the middle of it.' }); return; }
      if (!existing) {
        if (room.solo && userId !== room.hostId) { socket.emit('fq:joinRejected', { message: 'This is another player’s solo game' }); return; }
        if (isRunning(room)) { socket.emit('fq:joinRejected', { message: 'The game is already running. Wait until it ends.' }); return; }
        if (room.players.size >= MAX_PLAYERS) { socket.emit('fq:joinRejected', { message: 'The room is full' }); return; }
        clearJoinAttempt(userId, 'flags', room.code);
      }
      if (currentRoom && currentRoom !== room) leaveCurrent();
      currentRoom = room;
      socket.join(room.code);
      // The place in the room is taken before the database is asked for the picture: two players cannot take the last one, and
      // a connection that closes meanwhile frees it like any other
      const player = existing ?? {
        userId, username: socket.username!, ...NO_AVATAR, sockets: new Set<string>(), score: 0, correct: 0, half: 0,
        answered: 0, answerMs: 0, hintsLeft: room.settings.hints, results: [], usedHints: new Set<string>(), streak: 0,
      };
      player.sockets.add(socket.id);
      player.username = socket.username!;
      room.players.set(userId, player);
      room.emptySince = null;
      ensureHost(room);
      Object.assign(player, await getAvatar(userId));
      // The connection may have closed or moved to another room while the picture was fetched
      if (currentRoom !== room) return;
      socket.emit('fq:state', {
        ...roomInfo(room),
        question: room.phase === 'question' ? publicQuestion(room) : null,
        myAnswered: room.answers.has(userId),
        hintsLeft: player.hintsLeft,
        reveal: room.phase === 'reveal' ? room.lastReveal : null,
        over: room.phase === 'over' ? room.lastOver : null,
        chat: room.chat,
        at: Date.now(),
      });
      socket.to(room.code).emit('fq:room', roomInfo(room));
      clock.arrived(room, userId);
    });

    on('fq:leave', () => leaveCurrent());

    on('fq:settings', ({ settings }) => {
      const room = currentRoom;
      if (!room || room.hostId !== userId || room.phase !== 'lobby') return;
      room.settings = sanitizeSettings(settings, room.settings);
      broadcastRoom(room);
    });

    on('fq:start', ({ settings }) => {
      const room = currentRoom;
      if (!room || room.hostId !== userId || isRunning(room)) return;
      if (settings) room.settings = sanitizeSettings(settings, room.settings);
      startGame(room);
    });

    // Pause: anyone can stop the game; it goes on when everyone present is ready
    on('fq:pause', () => {
      const room = currentRoom;
      const player = room?.players.get(userId);
      if (!room || !player) return;
      clock.pause(room, player.username);
    });

    on('fq:ready', ({ ready }) => {
      if (currentRoom) clock.setReady(currentRoom, userId, ready);
    });

    on('fq:goOn', () => {
      if (currentRoom) clock.goOnWithout(currentRoom, userId);
    });

    on('fq:toLobby', () => {
      const room = currentRoom;
      if (!room || room.hostId !== userId || room.phase !== 'over') return;
      backToLobby(room);
    });

    on('fq:answer', ({ index, value }) => {
      if (currentRoom && typeof index === 'number') submitAnswer(currentRoom, userId, index, value);
    });

    // Hints are shown only to the player who asked (on all of their connections)
    on('fq:hint', ({ index, type }) => {
      const room = currentRoom;
      const player = room?.players.get(userId);
      const q = room?.questions[room.index];
      if (typeof type !== 'string' || !room || !player || !q || room.phase !== 'question' || room.paused || index !== room.index || room.answers.has(userId)) return;
      if (player.hintsLeft <= 0 || player.usedHints.has(type)) return;
      let payload: Record<string, unknown> | null = null;
      if (type === 'letters' && q.kind === 'write') payload = { letters: letterHint(q.code) };
      if (type === 'fifty' && (q.kind === 'choice' || q.kind === 'flagChoice')) {
        payload = { removed: fiftyFiftyHint(q).map(code => q.options!.indexOf(code)) };
      }
      if (!payload) return;
      player.hintsLeft -= 1;
      player.usedHints.add(type);
      for (const id of playerSockets(room, userId)) namespace.to(id).emit('fq:hint', { index, type, hintsLeft: player.hintsLeft, ...payload });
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
