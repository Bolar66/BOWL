import type { Namespace } from 'socket.io';

// The app-wide connection (the /presence namespace): who is online, and real-time notices (game invites,
// friend requests). The game rooms have their own connection, so this does not affect a game.
let presence: Namespace | null = null;
const socketCounts = new Map<number, number>();
interface RoomResolvers {
  // Name of the game and address of the room for invites
  name: string;
  path: (roomCode: string) => string;
  inGame: (userId: number) => boolean;
  isInRoom: (userId: number, roomCode: string) => boolean;
}
const resolvers: RoomResolvers[] = [];

export function attachPresence(ns: Namespace) {
  presence = ns;
}

export function userConnected(userId: number) {
  socketCounts.set(userId, (socketCounts.get(userId) ?? 0) + 1);
}

export function userDisconnected(userId: number) {
  const left = (socketCounts.get(userId) ?? 1) - 1;
  if (left <= 0) socketCounts.delete(userId);
  else socketCounts.set(userId, left);
}

// Room state is in each game's own module; the games tell this module who is playing and who is in which room
export function addRoomResolvers(game: RoomResolvers) {
  resolvers.push(game);
}

export function getPresence(userId: number): 'offline' | 'online' | 'playing' {
  if (resolvers.some(r => r.inGame(userId))) return 'playing';
  return socketCounts.has(userId) ? 'online' : 'offline';
}

// The game whose room the user is in (an invite takes the friend to the same room)
export function findRoomGame(userId: number, roomCode: string): { name: string; path: string } | null {
  const game = resolvers.find(r => r.isInRoom(userId, roomCode));
  return game ? { name: game.name, path: game.path(roomCode) } : null;
}

export function isOnline(userId: number) {
  return socketCounts.has(userId);
}

export function emitToUser(userId: number, event: string, data: unknown) {
  presence?.to(`user:${userId}`).emit(event, data);
}
