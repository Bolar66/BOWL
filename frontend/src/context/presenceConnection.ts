import { io } from 'socket.io-client';
import { SERVER_URL } from '../config';
import { currentToken } from './authStorage';

// The app-wide connection. The server closes it when the login ends, and a connection that the server has closed is not
// made again by itself.
//
// A new password ends every login, but this device gets a new one at once and connects again with it. A login that was ended
// on another device is not tried again.
export function connectPresence() {
  let used: string | null = null;
  const socket = io(`${SERVER_URL}/presence`, { auth: (cb) => { used = currentToken(); cb({ token: used }); } });
  // The new login and the news of the closed connection arrive in either order, so this is asked after both of them
  const connectAgain = () => {
    const login = currentToken();
    if (login && login !== used && !socket.active) socket.connect();
  };
  socket.on('disconnect', connectAgain);
  return { socket, onNewLogin: connectAgain };
}
