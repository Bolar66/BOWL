import { io, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';
import { SERVER_URL } from '../config';
import { currentToken } from '../context/authStorage';
import { record } from '../xray/log';
import { updateBegins, updateEnds } from './serverUpdate';
import { AWAY_MS } from './steadyConnection';

// The connections that stay open while the app is used: the rooms of the games, and the notices of the app. They can share
// one connection to the server, so all of them have the same options.
//
// A phone that has been without a network leaves an attempt hanging. By default it is given up only after 20 seconds, and the
// next one is made up to 5 seconds later.
export const LIVE_OPTIONS: Partial<ManagerOptions & SocketOptions> = { timeout: 6_000, reconnectionDelayMax: 3_000, autoConnect: false };

// When the server itself has closed or refused the connection, the library does not try again
const RETRY_MS = 3_000, LONGEST_RETRY_MS = 60_000;

// The buttons around a game: the waiting room, a break, the end of a game and the chat. A move in the game is not one of these.
// The game may have gone on, and the state of the game shows the player that the move was not made.
const ROOM_BUTTONS = /^(\w\w:(start|settings|addBot|removeBot|ready|goOn|toLobby|pause)|settings:update|game:(start|replay|pauseToggle)|ready:(submit|cancel|goOn)|room:(addBot|removeBot)|chat:send)$/;
// What was pressed this long ago is no longer what the player wants
const PRESSED_MS = 10_000;

// The server does not listen to anybody who is not in the room, and the library would send a message as soon as there is a
// connection, before the player has joined. So the buttons that are pressed without a connection wait. They wait also after
// the page has been in the background, because the connection may have died without the device noticing it.
function sendAfterJoining(socket: Socket) {
  const send = socket.emit;
  let waiting: { message: Parameters<Socket['emit']>; at: number }[] = [];
  let hiddenAt = 0;
  let unsure = false;
  socket.emit = (...message) => {
    if ((socket.connected && !unsure) || !ROOM_BUTTONS.test(message[0])) return send.apply(socket, message);
    waiting.push({ message, at: Date.now() });
    return socket;
  };
  // The first thing that the server tells is that the player is in the room
  socket.onAny(() => {
    unsure = false;
    const fresh = waiting.filter(({ at }) => Date.now() - at < PRESSED_MS);
    waiting = [];
    fresh.forEach(({ message }) => socket.emit(...message));
  });
  // The room is joined again after the same time in the background (steadyConnection.ts)
  return () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (Date.now() - hiddenAt >= AWAY_MS) unsure = true;
  };
}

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
  const onVisible = sendAfterJoining(socket);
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

  socket.on('connect', () => { connectedAt = Date.now(); updateEnds(); });
  socket.on('server:updating', updateBegins);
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

  return {
    socket,
    open: () => { document.addEventListener('visibilitychange', onVisible); socket.connect(); },
    close: () => { document.removeEventListener('visibilitychange', onVisible); clearTimeout(retry); socket.disconnect(); },
  };
}
