import type { Namespace } from 'socket.io';
import { createGameRow, getGameIdByRoomCode, getLatestGameByRoomCode, markGameStarted } from '../../db/gameQueries';
import { getAvatar, NO_AVATAR } from '../../db/avatars';
import { parseRoomCode } from '../../utils/validation';
import { addRoomResolvers } from '../../realtime/presence';
import { createChatComposer } from '../../realtime/roomChat';
import { allowJoinAttempt, clearJoinAttempt, roomNotFound, TOO_MANY_CODES_MESSAGE } from '../../realtime/joinGuard';
import type { AuthedSocket } from '../../realtime/socketAuth';
import { tellTime } from '../../realtime/serverTime';
import { TokenBucket } from '../../realtime/tokenBucket';
import { MAX_PLAYERS, STARTING_HEARTS, clampWinsRequired, sanitizeSettings } from './rules';
import { logger } from '../../utils/logger';
import { findSavedRoom } from '../savedRooms';
import { kpslSchemas, parsePayload } from '../../realtime/schemas';
import type { KpslClientPayloads } from '../../../../shared/socketEvents';
import {
  addBot, allRooms, broadcastPlayers, createRoom, emitToRoom, getRoom, getRoomJoinError, peopleIn, readyInfo, renameBotLike, roomStateFor, setNamespace,
} from './rooms';
import {
  beginGame, checkAllReady, checkResumeAfterPlayerReady, goOnWithout, manualPause, playerDisconnected, removePlayerFromRoom,
  submitPick,
} from './rounds';

// Rock-paper-scissors: socket events from the client. The handlers check permissions and input, then call the
// room (rooms.ts) and game functions (rounds.ts).

// Limit on messages per connection and event: normal play sends a few messages a second
const EVENTS_PER_SECOND = 20;
const EVENT_BURST = 40;
// Too many rejected joins close the connection. Guessing room codes is limited per user in
// realtime/joinGuard.ts; this stops one connection from asking the database for the same code over and over.
const MAX_REJECTED_JOINS = 15;

// Every client event goes through this: messages that come too fast are dropped, the content is checked with
// a schema (realtime/schemas.ts), the room code is normalised, and an error in one handler cannot bring down
// the whole server.
function onEvent<E extends keyof KpslClientPayloads>(
  socket: AuthedSocket,
  event: E,
  handler: (payload: KpslClientPayloads[E]) => unknown,
) {
  const bucket = new TokenBucket(EVENT_BURST, EVENTS_PER_SECOND);
  socket.on(event as string, (payload: unknown) => {
    if (!bucket.take()) return;
    const data = parsePayload(kpslSchemas[event], payload) as KpslClientPayloads[E] | null;
    const roomCode = data && parseRoomCode(data.roomCode);
    if (!roomCode) {
      logger.debug({ event, userId: socket.userId }, 'invalid socket message dropped');
      // The code comes from the address of the page, and a copied link may have something extra in it
      if (event === 'room:join') socket.emit('room:joinRejected', { message: roomNotFound('Rock Paper Scissors') });
      return;
    }
    // The device joins again by itself, but everything else is done by the player
    if (event !== 'room:join') getRoom(roomCode)?.away?.delete(socket.userId!);
    try {
      const result = handler({ ...data, roomCode });
      if (result instanceof Promise) result.catch(err => logger.error({ err }, `error in event ${event}`));
    } catch (err) {
      logger.error({ err }, `error in event ${event}`);
    }
  });
}

export function attachKpsl(namespace: Namespace) {
  setNamespace(namespace);

  // The friend list shows who is playing right now, and an invite can only be sent from a room the sender is
  // in
  addRoomResolvers({
    name: 'Rock Paper Scissors',
    path: (roomCode) => `/room/${roomCode}`,
    inGame: (userId) => [...allRooms()].some(room =>
      room.started && room.players.some(p => p.userId === userId && p.isConnected && !p.isBot)),
    isInRoom: (userId, roomCode) => !!getRoom(roomCode)?.players.some(p => p.userId === userId && !p.isBot),
  });

  namespace.on('connection', (socket: AuthedSocket) => {
    const userId = socket.userId!;
    let rejectedJoins = 0;
    const composeChat = createChatComposer(socket);

    const isInRoom = (roomCode: string) => !!getRoom(roomCode)?.players.some(p => p.userId === userId);

    // The player in this room on this connection (every event except joining needs this). To someone who is not
    // in the room it does not exist: a different answer would tell which guessed room codes are right.
    const me = (roomCode: string) => {
      const room = isInRoom(roomCode) ? getRoom(roomCode) : undefined;
      return { room, player: room?.players.find(p => p.sockets.has(socket.id)) };
    };

    tellTime(socket, 'room:time', new TokenBucket(EVENT_BURST, EVENTS_PER_SECOND));

    onEvent(socket, 'room:join', async ({ roomCode }) => {
      const reject = (message: string) => {
        socket.emit('room:joinRejected', { message });
        rejectedJoins += 1;
        if (rejectedJoins > MAX_REJECTED_JOINS) socket.disconnect(true);
      };

      // A player who is already in the room may always come back
      if (!isInRoom(roomCode) && !allowJoinAttempt(userId, 'kpsl', roomCode)) {
        socket.emit('room:joinRejected', { message: TOO_MANY_CODES_MESSAGE });
        socket.disconnect(true);
        return;
      }

      if (!getRoom(roomCode)) await findSavedRoom('kpsl', roomCode);
      // Nobody is let in on a connection that closed while the database was asked
      if (!socket.connected) return;
      // The room is not in memory: check in the database that it exists and has not been played yet
      if (!getRoom(roomCode)) {
        let game;
        try {
          game = await getLatestGameByRoomCode(roomCode);
        } catch (err) {
          logger.error({ err, room: roomCode }, 'fetching the room from the database failed');
          clearJoinAttempt(userId, 'kpsl', roomCode); // the player did nothing wrong
          reject('Server error. Please try again.');
          return;
        }
        if (!socket.connected) return;
        if (!game) { reject(roomNotFound('Rock Paper Scissors')); return; }
        if (!getRoom(roomCode)) {
          if (game.status !== 'lobby') { reject('This game has already ended'); return; }
          // null = the account of the host has been deleted
          createRoom(roomCode, game.hostUserId ?? undefined);
        }
      }

      const joinError = getRoomJoinError(roomCode, userId);
      if (joinError) { reject(joinError); return; }

      const room = getRoom(roomCode)!;
      clearJoinAttempt(userId, 'kpsl', roomCode);
      socket.join(roomCode);
      // The seat is taken before the database is asked for the picture: two players cannot take the last one, and a
      // connection that closes meanwhile frees it like any other
      const players = room.players;
      const existing = players.find(p => p.userId === userId);
      const player = existing ?? {
        sockets: new Set<string>(), userId, username: socket.username!,
        isHost: false, wasHost: false, isConnected: true, isBot: false, ...NO_AVATAR,
      };
      player.sockets.add(socket.id);
      let wasWaiting = false;

      if (existing) {
        // Coming back (page reload, lost connection, or a player who was turned into a bot)
        wasWaiting = !existing.isConnected;
        existing.isConnected = true;
        existing.username = socket.username!;
        existing.isBot = false;
        if (room.started) room.participants.add(userId);

        clearTimeout(room.timers.disconnect[userId]);
        delete room.timers.disconnect[userId];
        clearTimeout(room.timers.pauseGrace[userId]);
        delete room.timers.pauseGrace[userId];

        if (existing.wasHost) {
          players.forEach(p => (p.isHost = false));
          existing.isHost = true;
          existing.wasHost = false;
        } else if (!players.some(p => p.isHost)) existing.isHost = true; // after a restart, until the host is back
      } else {
        // The creator of the room is always the host; otherwise the host is whoever got there first
        const isCreator = userId === room.creatorId;
        if (isCreator) players.forEach(p => (p.isHost = false));
        player.isHost = isCreator || !players.some(p => p.isHost);
        players.push(player);
        renameBotLike(room, player);
      }

      Object.assign(player, await getAvatar(userId));
      // The player may have left while the picture was fetched
      if (!socket.connected || getRoom(roomCode) !== room || !room.players.includes(player)) return;
      broadcastPlayers(room);
      socket.emit('room:state', { ...roomStateFor(room, userId), at: Date.now() });
      if (wasWaiting) checkResumeAfterPlayerReady(room);
    });

    onEvent(socket, 'room:leave', ({ roomCode }) => {
      const { room, player } = me(roomCode);
      if (!room || !player) return;
      socket.leave(roomCode);
      // Leaving is for the player and not for the tab. An old connection of a phone may also look open for a while.
      for (const id of player.sockets) {
        if (id === socket.id) continue;
        namespace.to(id).emit('room:joinRejected', { message: 'You left this room in another tab or on another device.' });
        namespace.in(id).socketsLeave(roomCode);
      }
      removePlayerFromRoom(room, player.userId);
    });

    // The host can fill free seats with bots before the game starts (testing and playing alone)
    onEvent(socket, 'room:addBot', ({ roomCode }) => {
      const { room, player } = me(roomCode);
      if (!room || !player?.isHost || room.started) return;
      if (room.players.length >= MAX_PLAYERS) {
        socket.emit('error:message', { message: 'The room is full' });
        return;
      }
      addBot(room);
      broadcastPlayers(room);
    });

    onEvent(socket, 'room:removeBot', ({ roomCode, userId: botId }) => {
      const { room, player } = me(roomCode);
      if (!room || !player?.isHost || room.started) return;
      // Also a bot that took the place of a player who left
      room.players = room.players.filter(p => p.userId !== botId || !p.isBot);
      broadcastPlayers(room);
    });

    onEvent(socket, 'settings:update', ({ roomCode, settings }) => {
      const { room, player } = me(roomCode);
      if (!room || !player?.isHost || room.started) return;
      room.lobbySettings = sanitizeSettings(settings);
      socket.to(roomCode).emit('settings:update', room.lobbySettings);
    });

    onEvent(socket, 'game:start', async ({ roomCode, winsRequired, mode, speed, roundGap, firstRoundSeconds, laterRoundSeconds }) => {
      const { room, player } = me(roomCode);
      if (!room) return;
      if (!player || !player.isHost) {
        socket.emit('error:message', { message: 'Only the host can start the game' });
        return;
      }
      if (room.started) return;
      if (room.players.length < 2) {
        socket.emit('error:message', { message: 'At least 2 players are needed' });
        return;
      }

      const settings = sanitizeSettings({ winsRequired, mode, speed, roundGap, firstRoundSeconds, laterRoundSeconds });
      try {
        // In a rematch ("back to the lobby") the game row already exists, otherwise it is looked up by room
        // code
        const gameId = room.gameId ?? await getGameIdByRoomCode(roomCode);
        if (!gameId) { socket.emit('error:message', { message: 'Room not found' }); return; }
        room.gameId = gameId;
        await markGameStarted(gameId, peopleIn(room), settings.mode, settings.winsRequired);
      } catch (err) {
        logger.error({ err, room: roomCode }, 'starting the game failed');
        socket.emit('error:message', { message: 'Server error. Please try again.' });
        return;
      }
      // While the start was being saved the game may have started already (two taps), or the others may have left
      if (room.started || getRoom(roomCode) !== room) return;
      if (room.players.length < 2) {
        socket.emit('error:message', { message: 'At least 2 players are needed' });
        return;
      }

      beginGame(room, settings);
    });

    onEvent(socket, 'ready:submit', ({ roomCode }) => {
      const room = getRoom(roomCode);
      if (!room?.awaitingReady || !room.players.some(p => p.userId === userId)) return;
      if (!room.readyPlayers.has(userId)) room.readyAt = Date.now();
      room.readyPlayers.add(userId);
      emitToRoom(room, 'ready:status', readyInfo(room));
      checkAllReady(room);
    });

    onEvent(socket, 'ready:goOn', ({ roomCode }) => {
      const room = getRoom(roomCode);
      if (room) goOnWithout(room, userId);
    });

    onEvent(socket, 'ready:cancel', ({ roomCode }) => {
      const room = getRoom(roomCode);
      if (!room?.awaitingReady) return;
      room.readyPlayers.delete(userId);
      emitToRoom(room, 'ready:status', readyInfo(room));
    });

    // "Play again": a new game row in the database, the room and players stay
    onEvent(socket, 'game:replay', async ({ roomCode, autoStart, mode, winsRequired }) => {
      const { room, player } = me(roomCode);
      if (!room) {
        socket.emit('error:message', { message: 'Room not found on the server' });
        return;
      }
      if (!player || !player.isHost) {
        socket.emit('error:message', { message: 'Only the host can start a new game' });
        return;
      }
      // Only after the end of a game
      if (room.started) return;
      const finalMode = mode === 'extended' ? 'extended' : 'classic';
      const finalWins = clampWinsRequired(winsRequired);
      if (autoStart && room.players.length < 2) {
        socket.emit('error:message', { message: 'At least 2 players are needed' });
        return;
      }

      let gameId: number;
      try {
        ({ id: gameId } = await createGameRow(finalMode, finalWins, player.userId, peopleIn(room)));
        if (autoStart) await markGameStarted(gameId, peopleIn(room), finalMode, finalWins);
      } catch (err) {
        logger.error({ err }, 'creating the new game failed');
        socket.emit('error:message', { message: 'Server error. Please try again.' });
        return;
      }
      // After two taps the first one may have led to a game that is on already: its result belongs to its own row
      if (room.started || getRoom(roomCode) !== room) return;
      room.gameId = gameId;

      if (autoStart) {
        const { speed, roundGapSeconds: roundGap, firstRoundSeconds, laterRoundSeconds } = room;
        room.currentRound = -1;
        beginGame(room, sanitizeSettings({ winsRequired: finalWins, mode: finalMode, speed, roundGap, firstRoundSeconds, laterRoundSeconds }));
        return;
      }
      room.wins = {};
      room.symbolStats = {};
      room.hearts = {};
      room.players.forEach(p => { room.hearts[p.userId] = STARTING_HEARTS; });
      room.dnf = new Set();
      room.picks = {};
      room.currentRound = -1;
      delete room.lastCompletedRound;
      room.winsRequired = finalWins;
      room.mode = finalMode;
      delete room.lastReveal;
      delete room.gameOverWinner;
      delete room.gameOverReason;

      emitToRoom(room, 'game:reset', { mode: finalMode, winsRequired: finalWins });
    });

    onEvent(socket, 'pick:submit', ({ roomCode, symbol }) => {
      const room = getRoom(roomCode);
      if (room) submitPick(room, userId, symbol);
    });

    // Chat: only players in the room
    onEvent(socket, 'chat:send', ({ roomCode, text, emote }) => {
      const room = getRoom(roomCode);
      const sender = room?.players.find(p => p.userId === userId);
      if (!room || !sender) return;
      const message = composeChat(sender, { text, emote }, room.chat);
      if (message) emitToRoom(room, 'chat:message', message);
    });

    // Hidden surprise in the win dialog: only the winner of the game, once per game, visible to everyone
    onEvent(socket, 'easter:light', ({ roomCode }) => {
      const room = getRoom(roomCode);
      const winner = room?.gameOverWinner;
      if (!room || !winner || winner !== socket.username || room.started || room.easterEggUsed) return;
      room.easterEggUsed = true;
      emitToRoom(room, 'easter:light', { userId, username: socket.username });
    });

    onEvent(socket, 'game:pauseToggle', ({ roomCode }) => {
      const room = getRoom(roomCode);
      const player = room?.players.find(p => p.userId === userId);
      if (!room || !player || !room.started || room.awaitingReady) return;
      manualPause(room, player);
    });

    socket.on('disconnect', () => {
      for (const room of [...allRooms()]) {
        const player = room.players.find(p => p.sockets.delete(socket.id));
        if (!player || player.sockets.size > 0) continue;
        // A player who leaves from the lobby leaves the room; during a game the seat is kept for a return
        if (!room.started) removePlayerFromRoom(room, player.userId);
        else playerDisconnected(room, player);
      }
    });
  });
}
