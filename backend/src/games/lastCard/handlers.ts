import type { Namespace } from 'socket.io';
import { lastCardSchemas } from '../../realtime/schemas';
import type { LastCardSettings } from '../../../../shared/lastCard';
import type { LastCardClientPayloads } from '../../../../shared/socketEvents';
import { attachRooms } from '../roomConnection';
import { clock } from './clock';
import { backToLobby, isRunning, playerArrived, playerIsBack, startGame, stopWaiting, submitCall, submitCatch, submitMove } from './game';
import {
  addBot, broadcastRoom, createRoom, ensureHost, MAX_PLAYERS, ownCards, roomInfo, rooms, sanitizeSettings, setNamespace, type Player, type Room,
} from './rooms';

// Last Card (the /last-card namespace): socket events from the client. What is the same in all games with rooms is in
// roomConnection.ts.

export function attachLastCard(namespace: Namespace) {
  setNamespace(namespace);

  attachRooms<LastCardClientPayloads, LastCardClientPayloads['lc:create'], LastCardSettings, Player, Room>(namespace, {
    kind: 'lastCard', prefix: 'lc', name: 'Last Card', path: '/last-card', maxPlayers: MAX_PLAYERS, schemas: lastCardSchemas,
    rooms, isRunning, ensureHost, roomInfo, broadcastRoom, sanitizeSettings, startGame, backToLobby, stopWaiting,
    clock: { ...clock, arrived: (room, userId) => { clock.arrived(room, userId); playerArrived(room, userId); } },
    createRoom: (userId, { solo }) => createRoom(userId, !!solo),
    newPlayer: () => ({ missed: 0 }),
    // The own cards are told only to the player
    stateFor: (room, { userId }) => ({ mine: ownCards(room, userId) }),
  }, (on, { userId, room: currentRoom }) => {
    // Runs only when the player is in a room
    const inRoom = (action: (room: Room) => unknown) => { const room = currentRoom(); if (room) action(room); };
    // The host can fill the empty places with bots
    const inLobby = (action: (room: Room) => void) => inRoom(room => {
      if (room.phase !== 'lobby' || room.hostId !== userId) return;
      action(room);
      broadcastRoom(room);
    });

    on('lc:throw', ({ card, colour, more }) => inRoom(room => submitMove(room, userId, { do: 'throw', card, colour, more })));
    on('lc:draw', () => inRoom(room => submitMove(room, userId, { do: 'draw' })));
    on('lc:keep', () => inRoom(room => submitMove(room, userId, { do: 'keep' })));
    on('lc:doubt', () => inRoom(room => submitMove(room, userId, { do: 'doubt' })));
    on('lc:say', () => inRoom(room => submitCall(room, userId)));
    on('lc:catch', () => inRoom(room => submitCatch(room, userId)));
    on('lc:back', () => inRoom(room => playerIsBack(room, userId)));
    on('lc:addBot', () => inLobby(addBot));
    on('lc:removeBot', ({ userId: botId }) => inLobby(room => { room.bots = room.bots.filter(b => b.userId !== botId); }));
  });
}
