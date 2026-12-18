import type { Socket } from 'socket.io';
import jwt from 'jsonwebtoken';

// Socket-yhteys tunnistetaan samalla JWT:llä kuin REST-pyynnöt. Kaikki nimiavaruudet käyttävät tätä.
export interface AuthedSocket extends Socket {
  userId?: number;
  username?: string;
}

export function authenticateSocket(socket: AuthedSocket, next: (err?: Error) => void) {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('Token puuttuu'));
  jwt.verify(token, process.env.JWT_SECRET!, (err: any, payload: any) => {
    if (err) return next(new Error('Virheellinen token'));
    socket.userId = payload.userId;
    socket.username = payload.username;
    next();
  });
}
