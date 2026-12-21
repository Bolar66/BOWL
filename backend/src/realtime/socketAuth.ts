import type { Socket } from 'socket.io';
import { verifyToken } from '../auth/tokens';
import { logger } from '../utils/logger';

// Socket-yhteys tunnistetaan samalla JWT:llä kuin REST-pyynnöt. Kaikki nimiavaruudet käyttävät tätä.
export interface AuthedSocket extends Socket {
  userId?: number;
  username?: string;
}

export function authenticateSocket(socket: AuthedSocket, next: (err?: Error) => void) {
  verifyToken(socket.handshake.auth?.token).then(claims => {
    // Frontend kirjaa käyttäjän ulos tällä viestillä
    if (!claims) return next(new Error('Virheellinen token'));
    socket.userId = claims.userId;
    socket.username = claims.username;
    next();
  }).catch(err => {
    logger.error({ err }, 'Socket-yhteyden tunnistus epäonnistui');
    next(new Error('Palvelinvirhe'));
  });
}
