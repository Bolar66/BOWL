import type { Namespace } from 'socket.io';
import { knockoutSchemas } from '../../realtime/schemas';
import type { KnockoutSettings } from '../../../../shared/knockout';
import type { KnockoutClientPayloads } from '../../../../shared/socketEvents';
import { attachRooms } from '../roomConnection';
import { clock } from './clock';
import { backToLobby, isRunning, playerArrived, startGame, startWhenGuessed, submitGuess, submitPick } from './cup';
import { addBot, broadcastRoom, createRoom, ensureHost, MAX_PLAYERS, roomInfo, rooms, sanitizeSettings, setNamespace, type Player, type Room } from './rooms';

// Knockout (the /knockout namespace): socket events from the client. What is the same in all games with rooms is in
// roomConnection.ts.

export function attachKnockout(namespace: Namespace) {
  setNamespace(namespace);

  attachRooms<KnockoutClientPayloads, KnockoutClientPayloads['ko:create'], KnockoutSettings, Player, Room>(namespace, {
    kind: 'knockout', prefix: 'ko', name: 'Rock Paper Scissors', path: '/knockout', maxPlayers: MAX_PLAYERS, schemas: knockoutSchemas,
    // Somebody who comes late can still watch and guess
    joinsLate: true,
    rooms, isRunning, ensureHost, roomInfo, broadcastRoom, sanitizeSettings, startGame, backToLobby,
    clock: { ...clock, arrived: (room, userId) => { clock.arrived(room, userId); playerArrived(room); } },
    createRoom: userId => createRoom(userId),
    newPlayer: () => ({}),
    // The own pick and guess are told only to the player
    stateFor: (room, { userId }) => ({
      mine: {
        guess: room.guesses.get(userId) ?? null,
        pick: room.match === null || room.phase !== 'pick' ? null : room.picks[room.bracket.slice(room.match * 2, room.match * 2 + 2).indexOf(userId)] ?? null,
      },
    }),
    stopWaiting: (room) => {
      if (room.phase !== 'break') return;
      startWhenGuessed(room);
      broadcastRoom(room);
    },
  }, (on, { userId, room: currentRoom }) => {
    // Runs only when the player is in a room
    const inRoom = (action: (room: Room) => unknown) => { const room = currentRoom(); if (room) action(room); };
    // The host can fill the bracket with bots
    const inLobby = (action: (room: Room) => void) => inRoom(room => {
      if (room.phase !== 'lobby' || room.hostId !== userId) return;
      action(room);
      broadcastRoom(room);
    });

    on('ko:guess', ({ match, side }) => inRoom(room => submitGuess(room, userId, match, side)));
    on('ko:pick', ({ match, round, symbol }) => inRoom(room => submitPick(room, userId, match, round, symbol)));
    on('ko:addBot', () => inLobby(addBot));
    on('ko:removeBot', ({ userId: botId }) => inLobby(room => { room.bots = room.bots.filter(b => b.userId !== botId); }));
  });
}
