import type { Namespace } from 'socket.io';
import { fiftyTwoSchemas } from '../../realtime/schemas';
import type { FiftyTwoSettings } from '../../../../shared/fiftyTwo';
import type { FiftyTwoClientPayloads } from '../../../../shared/socketEvents';
import { attachRooms } from '../roomConnection';
import { clock } from './clock';
import { backToLobby, isRunning, playerArrived, playerIsBack, startGame, stopWaiting, submitAnswer, submitCard, submitPicks, submitSwap } from './game';
import { addBot, broadcastRoom, createRoom, ensureHost, MAX_PLAYERS, ownCards, roomInfo, rooms, setNamespace, type Player, type Room } from './rooms';

// 52 (the /fifty-two namespace): socket events from the client. What is the same in all games with rooms is in
// roomConnection.ts.

export function attachFiftyTwo(namespace: Namespace) {
  setNamespace(namespace);

  attachRooms<FiftyTwoClientPayloads, FiftyTwoClientPayloads['ft:create'], FiftyTwoSettings, Player, Room>(namespace, {
    kind: 'fiftyTwo', prefix: 'ft', name: '52', path: '/fifty-two', maxPlayers: MAX_PLAYERS, schemas: fiftyTwoSchemas,
    rooms, isRunning, ensureHost, roomInfo, broadcastRoom, startGame, backToLobby, stopWaiting,
    // The rules leave nothing to choose
    sanitizeSettings: (_, current) => current,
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

    on('ft:swap', ({ cards }) => inRoom(room => submitSwap(room, userId, cards)));
    on('ft:pick', ({ cards }) => inRoom(room => submitPicks(room, userId, cards)));
    on('ft:tell', ({ aloud }) => inRoom(room => submitAnswer(room, userId, aloud)));
    on('ft:play', ({ card }) => inRoom(room => submitCard(room, userId, card)));
    on('ft:back', () => inRoom(room => playerIsBack(room, userId)));
    on('ft:addBot', () => inLobby(addBot));
    on('ft:removeBot', ({ userId: botId }) => inLobby(room => { room.bots = room.bots.filter(b => b.userId !== botId); }));
  });
}
