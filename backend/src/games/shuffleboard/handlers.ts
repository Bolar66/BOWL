import type { Namespace } from 'socket.io';
import { shuffleboardSchemas } from '../../realtime/schemas';
import type { ShuffleboardSettings } from '../../../../shared/shuffleboard';
import type { ShuffleboardClientPayloads } from '../../../../shared/socketEvents';
import { attachRooms } from '../roomConnection';
import { clock } from './clock';
import { backToLobby, deviceHasShown, isRunning, playerArrived, startGame, stopWaiting, submitThrow } from './game';
import {
  broadcastRoom, createRoom, ensureHost, MAX_PLAYERS, publicTurn, roomEmit, roomInfo, rooms, sanitizeSettings, setNamespace, type Player, type Room,
} from './rooms';

// Shuffleboard (the /shuffleboard namespace): socket events from the client. The same engine runs a game between two
// friends and one against Otto. What is the same in all games with rooms is in roomConnection.ts.

export function attachShuffleboard(namespace: Namespace) {
  setNamespace(namespace);

  attachRooms<ShuffleboardClientPayloads, ShuffleboardClientPayloads['sb:create'], ShuffleboardSettings, Player, Room>(namespace, {
    kind: 'shuffleboard', prefix: 'sb', name: 'Shuffleboard', path: '/shuffleboard', maxPlayers: MAX_PLAYERS, schemas: shuffleboardSchemas,
    rooms, isRunning, ensureHost, roomInfo, broadcastRoom, sanitizeSettings, startGame, backToLobby, stopWaiting,
    clock: { ...clock, arrived: (room, userId) => { clock.arrived(room, userId); playerArrived(room, userId); } },
    createRoom: (userId, { solo }) => createRoom(userId, !!solo),
    newPlayer: () => ({ shown: -1, missed: 0 }),
    // The device starts from the present table, so it has nothing older to show
    stateFor: (room, player) => {
      player.shown = -1;
      return { table: room.table, turn: publicTurn(room), over: room.lastOver };
    },
  }, (on, { userId, room: currentRoom }) => {
    // Runs only when the player is in a room
    const inRoom = (action: (room: Room) => unknown) => { const room = currentRoom(); if (room) action(room); };

    on('sb:throw', ({ index, shot }) => inRoom(room => submitThrow(room, userId, index, shot)));
    on('sb:shown', ({ index }) => inRoom(room => deviceHasShown(room, userId, index)));
    // The other player sees the hand move the weight
    on('sb:aim', ({ x, y }) => inRoom(room => {
      if (isRunning(room) && room.teams[room.table.team] === userId) roomEmit(room, 'sb:aim', { index: room.table.index, x, y });
    }));
  });
}
