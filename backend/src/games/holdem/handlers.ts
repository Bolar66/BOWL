import type { Namespace } from 'socket.io';
import { holdemSchemas } from '../../realtime/schemas';
import type { HoldemSettings } from '../../../../shared/holdem';
import type { HoldemClientPayloads } from '../../../../shared/socketEvents';
import { attachRooms } from '../roomConnection';
import { clock } from './clock';
import { backToLobby, isRunning, playerArrived, playerIsBack, startGame, stopWaiting, submitMove } from './game';
import {
  addBot, broadcastRoom, createRoom, ensureHost, MAX_PLAYERS, ownCards, roomInfo, rooms, sanitizeSettings, setNamespace, type Player, type Room,
} from './rooms';

// Texas hold'em (the /holdem namespace): socket events from the client. What is the same in all games with rooms is in
// roomConnection.ts.

export function attachHoldem(namespace: Namespace) {
  setNamespace(namespace);

  attachRooms<HoldemClientPayloads, HoldemClientPayloads['he:create'], HoldemSettings, Player, Room>(namespace, {
    kind: 'holdem', prefix: 'he', name: 'Texas Hold’em', path: '/holdem', maxPlayers: MAX_PLAYERS, schemas: holdemSchemas,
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

    on('he:fold', () => inRoom(room => submitMove(room, userId, { do: 'fold' })));
    on('he:call', () => inRoom(room => submitMove(room, userId, { do: 'call' })));
    on('he:raise', ({ to }) => inRoom(room => submitMove(room, userId, { do: 'raise', to })));
    on('he:back', () => inRoom(room => playerIsBack(room, userId)));
    on('he:addBot', () => inLobby(addBot));
    on('he:removeBot', ({ userId: botId }) => inLobby(room => { room.bots = room.bots.filter(b => b.userId !== botId); }));
  });
}
