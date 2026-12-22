import type { Namespace } from 'socket.io';
import { securityEvent } from '../security/events';
import type { AuthedSocket } from './socketAuth';

// A player has one connection per open tab and device in each namespace. Without a limit one account could open connections
// without end, and every one of them has message limits of its own.
//
// The oldest connection is closed and not the new one refused: after a break in the network the old ones may still look
// open for a while, and the player must get back into the game.
export const MAX_CONNECTIONS = 8;

export function limitConnections(ns: Namespace) {
  const byUser = new Map<number, AuthedSocket[]>();
  ns.on('connection', (socket: AuthedSocket) => {
    const userId = socket.userId!;
    const open = byUser.get(userId) ?? [];
    byUser.set(userId, open);
    open.push(socket);
    socket.on('disconnect', () => {
      open.splice(open.indexOf(socket), 1);
      if (open.length === 0 && byUser.get(userId) === open) byUser.delete(userId);
    });
    if (open.length > MAX_CONNECTIONS) {
      securityEvent('rate_limited', { userId, details: { limit: 'connections' } });
      open[0]!.disconnect(true);
    }
  });
}
