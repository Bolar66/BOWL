import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { KpslClientEvents, UntypedEvents } from '../../../shared/socketEvents';

// Outgoing messages are typed with the shared types: a wrong message name or field is a compile error
export type KpslSocket = Socket<UntypedEvents, KpslClientEvents>;
import { SERVER_URL } from '../config';
import { currentToken } from '../context/authStorage';

export function useSocket(token: string | null) {
  // The socket is created without a connection; connecting and disconnecting are done in an effect. The token
  // is read on every connection, so renewing it does not create a new socket in the middle of a game.
  const signedIn = !!token;
  const socket = useMemo<KpslSocket | null>(
    () => (signedIn ? io(SERVER_URL || undefined, { auth: (cb) => cb({ token: currentToken() }), autoConnect: false }) : null),
    [signedIn]
  );

  // The state of the connection is read straight from the socket. The same server connection is often already
  // open for the app's presence connection (Socket.IO shares it), so this socket can connect as soon as it is
  // created, before any listener is in place. Listening only to the 'connect' event would then leave the
  // "Connection lost" notice on the screen although the connection works.
  const subscribe = useCallback((onChange: () => void) => {
    if (!socket) return () => {};
    socket.on('connect', onChange);
    socket.on('disconnect', onChange);
    return () => {
      socket.off('connect', onChange);
      socket.off('disconnect', onChange);
    };
  }, [socket]);
  const connected = useSyncExternalStore(subscribe, () => socket?.connected ?? false);

  useEffect(() => {
    if (!socket) return;
    if (!socket.connected) socket.connect();
    return () => { socket.disconnect(); };
  }, [socket]);

  return { socket, connected };
}
