import type { Namespace } from 'socket.io';
import { triviaSchemas } from '../../realtime/schemas';
import type { TriviaClientPayloads } from '../../../../shared/socketEvents';
import { HOST_ID, type TriviaSettings } from '../../../../shared/trivia';
import { TokenBucket } from '../../realtime/tokenBucket';
import { attachRooms } from '../roomConnection';
import { chipsDone, dropChip } from './chipPhase';
import { clock } from './clock';
import { backToLobby, isRunning, pickTopic, startGame, stateOfPhase, stopWaiting, submitAnswer } from './game';
import { answerOpening } from './openingPhase';
import { currentTable, openAt, stopTurn } from './ten/phase';
import {
  MAX_PLAYERS, broadcastRoom, createRoom, currentRound, ensureHost, handOf, roomEmit, roomInfo, rooms, sanitizeSettings,
  setNamespace, type Player, type Room,
} from './rooms';

// Trivia quiz (the /trivia namespace): socket events from the client. The same engine runs solo games (a room for
// one) and multiplayer. What is the same in both quizzes is in roomConnection.ts. The handlers check permissions and call
// the functions in game.ts.

export function attachTrivia(namespace: Namespace) {
  setNamespace(namespace);

  attachRooms<TriviaClientPayloads, TriviaClientPayloads['tv:create'], TriviaSettings, Player, Room>(namespace, {
    kind: 'trivia', prefix: 'tv', name: 'Brain Bowl', path: '/trivia', maxPlayers: MAX_PLAYERS, schemas: triviaSchemas,
    rooms, clock, isRunning, ensureHost, roomInfo, broadcastRoom, sanitizeSettings, startGame, backToLobby, stopWaiting,
    createRoom: (userId, { solo }) => createRoom(userId, !!solo),
    newPlayer: () => ({ score: 0, correct: 0, closest: 0, answered: 0, answerMs: 0, streak: 0, boost: 0, secrets: [] }),
    stateFor: (room, player) => ({
      ...stateOfPhase(room),
      myAnswer: room.phase === 'question' ? currentRound(room)?.answers.get(player.userId)?.value ?? null : null,
      hand: handOf(room, player),
    }),
  }, (on, { userId, room: currentRoom }) => {
    // Runs only when the player is in a room
    const inRoom = (action: (room: Room) => unknown) => { const room = currentRoom(); if (room) action(room); };

    // Something is thrown at another player or at the host. Nobody is disturbed while they think.
    const throws = new TokenBucket(4, 0.7);
    on('tv:throw', ({ to, what }) => inRoom(room => {
      if (!isRunning(room) || room.paused || room.phase === 'question' || room.phase === 'opening' || to === userId) return;
      if (room.phase === 'ten' && currentTable(room)?.turnId === to) return;
      if (to !== HOST_ID && !room.players.get(to)?.sockets.size) return;
      if (throws.take()) roomEmit(room, 'tv:thrown', { from: userId, to, what });
    }));
    on('tv:openingAnswer', ({ value }) => inRoom(room => answerOpening(room, userId, value)));
    on('tv:chip', (chip) => inRoom(room => dropChip(room, userId, chip)));
    on('tv:chipsDone', () => inRoom(room => chipsDone(room, userId)));
    on('tv:pickTopic', ({ topic, boost }) => inRoom(room => pickTopic(room, userId, topic, boost)));
    on('tv:open', ({ turn, option }) => inRoom(room => openAt(room, userId, turn, option)));
    on('tv:stop', ({ turn }) => inRoom(room => stopTurn(room, userId, turn)));
    on('tv:answer', ({ index, value }) => inRoom(room => submitAnswer(room, userId, index, value)));
  });
}
