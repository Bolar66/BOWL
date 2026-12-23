import type { Namespace } from 'socket.io';
import { flagSchemas } from '../../realtime/schemas';
import type { FlagClientPayloads } from '../../../../shared/socketEvents';
import { connectedPlayers } from '../clock';
import { attachQuiz } from '../quizConnection';
import { clock } from './clock';
import { backToLobby, startGame, submitAnswer } from './game';
import { fiftyFiftyHint, letterHint } from './quiz';
import {
  isQuizLevel, MAX_PLAYERS, MAX_PRACTICE, VALID_CODES, broadcastRoom, createRoom, ensureHost, isRunning,
  playerSockets, publicQuestion, roomInfo, rooms, sanitizeSettings, setNamespace, type Player, type Room, type Settings,
} from './rooms';

// Flag quiz (the /flags namespace): socket events from the client. The same engine runs solo games (a room
// for one) and multiplayer. What is the same in both quizzes is in quizConnection.ts. The handlers check permissions and
// call the functions in game.ts.

export function attachFlagQuiz(namespace: Namespace) {
  setNamespace(namespace);

  attachQuiz<FlagClientPayloads, FlagClientPayloads['fq:create'], Settings, Player, Room>(namespace, {
    kind: 'flags', prefix: 'fq', name: 'Flag Quiz', path: '/flag-quiz', maxPlayers: MAX_PLAYERS, schemas: flagSchemas,
    rooms, clock, isRunning, ensureHost, roomInfo, broadcastRoom, sanitizeSettings, startGame, backToLobby,
    createRoom: (userId, { solo, level, practice }) => {
      // Practice on missed flags: only known flags, no duplicates
      const codes = [...new Set((practice ?? []).filter(c => VALID_CODES.has(c)))].slice(0, MAX_PRACTICE);
      return createRoom(userId, !!solo || codes.length > 0, isQuizLevel(level) ? level : 'tourist', codes.length ? codes : null);
    },
    newPlayer: (room) => ({
      score: 0, correct: 0, half: 0, answered: 0, answerMs: 0, hintsLeft: room.settings.hints, results: [], usedHints: new Set(), streak: 0,
    }),
    stateFor: (room, player) => ({
      question: room.phase === 'question' ? publicQuestion(room) : null,
      myAnswered: room.answers.has(player.userId),
      hintsLeft: player.hintsLeft,
      reveal: room.phase === 'reveal' ? room.lastReveal : null,
      over: room.phase === 'over' ? room.lastOver : null,
    }),
    stopWaiting: (room) => {
      const present = connectedPlayers(room);
      if (room.phase === 'question' && !room.paused && present.length > 0 && present.every(p => room.answers.has(p.userId))) {
        clock.schedule(room, 'revealQuestion', 300);
      }
    },
  }, (on, { userId, room: currentRoom }) => {
    on('fq:answer', ({ index, value }) => {
      const room = currentRoom();
      if (room) submitAnswer(room, userId, index, value);
    });

    // Hints are shown only to the player who asked (on all of their connections)
    on('fq:hint', ({ index, type }) => {
      const room = currentRoom();
      const player = room?.players.get(userId);
      const q = room?.questions[room.index];
      if (!room || !player || !q || room.phase !== 'question' || room.paused || index !== room.index || room.answers.has(userId)) return;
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
  });
}
