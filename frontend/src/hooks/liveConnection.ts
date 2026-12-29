import { io, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';
import { SERVER_URL } from '../config';
import { currentToken } from '../context/authStorage';
import { record } from '../xray/log';

// The connections that stay open while the app is used: the rooms of the games, and the notices of the app. They can share
// one connection to the server, so all of them have the same options.
//
// A phone that has been without a network leaves an attempt hanging. By default it is given up only after 20 seconds, and the
// next one is made up to 5 seconds later.
export const LIVE_OPTIONS: Partial<ManagerOptions & SocketOptions> = { timeout: 6_000, reconnectionDelayMax: 3_000, autoConnect: false };

// When the server itself has closed or refused the connection, the library does not try again
const RETRY_MS = 3_000, LONGEST_RETRY_MS = 60_000;

export interface LiveConnection {
  socket: Socket;
  open: () => void;
  close: () => void;
}

// loginEnded: the server no longer accepts the login of this device
export function liveConnection(namespace: '' | '/presence' | '/flags' | '/trivia' | '/shuffleboard' | '/knockout' | '/last-card' | '/fifty-two' | '/holdem', loginEnded: () => void): LiveConnection {
  let used: string | null = null;
  let retries = 0;
  let connectedAt = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const socket = io(`${SERVER_URL}${namespace}` || undefined, {
    ...LIVE_OPTIONS,
    // The token is read for every connection: a renewed one does not interrupt a game
    auth: (cb) => { used = currentToken(); cb({ token: used }); },
  });
  // The X-ray shows the messages of the games, without the questions about what time it is
  if (namespace !== '/presence') {
    const keep = (out: boolean) => (name: string, data: unknown) => { if (!name.endsWith(':time')) record(namespace, out, name, data); };
    socket.onAny(keep(false));
    socket.onAnyOutgoing(keep(true));
  }
  const tryAgain = () => {
    clearTimeout(retry);
    retry = setTimeout(() => socket.connect(), Math.min(RETRY_MS * 2 ** retries, LONGEST_RETRY_MS));
    retries += 1;
  };

  socket.on('connect', () => { connectedAt = Date.now(); });
  // The login has ended, or too many tabs are open. The next attempt tells which one it was.
  socket.on('disconnect', reason => {
    if (reason !== 'io server disconnect') return;
    if (Date.now() - connectedAt > LONGEST_RETRY_MS) retries = 0;
    tryAgain();
  });
  socket.on('connect_error', err => {
    // The connection itself failed, and the library goes on trying
    if (socket.active) return;
    // A new password ends the old login and brings a new one, which may have arrived meanwhile
    if (err.message === 'Invalid token' && used === currentToken()) loginEnded();
    else tryAgain();
  });

  return { socket, open: () => { socket.connect(); }, close: () => { clearTimeout(retry); socket.disconnect(); } };
}
