import type { Socket } from 'socket.io';
import { verifyToken } from '../auth/tokens';
import { logger } from '../utils/logger';

// A socket connection is authenticated with the same JWT as REST requests. All namespaces use this.
export interface AuthedSocket extends Socket {
  userId?: number;
  username?: string;
  sessionId?: number | null;
}

export function authenticateSocket(socket: AuthedSocket, next: (err?: Error) => void) {
  verifyToken(socket.handshake.auth?.token).then(claims => {
    // The frontend logs the user out on this message
    if (!claims) return next(new Error('Invalid token'));
    socket.userId = claims.userId;
    socket.username = claims.username;
    socket.sessionId = claims.sessionId;
    next();
  }).catch(err => {
    logger.error({ err }, 'authenticating the socket connection failed');
    next(new Error('Server error. Please try again.'));
  });
}
