import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Socket } from 'socket.io-client';
import type { KpslClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import { liveConnection } from './liveConnection';

// Outgoing messages are typed with the shared types: a wrong message name or field is a compile error
export type KpslSocket = Socket<UntypedEvents, KpslClientEvents>;

// logout has to stay the same between renders: a new one makes a new connection
export function useSocket(token: string | null, logout: () => void) {
  // The socket is created without a connection; connecting and disconnecting are done in an effect
  const signedIn = !!token;
  const live = useMemo(() => (signedIn ? liveConnection('', logout) : null), [signedIn, logout]);
  const socket: KpslSocket | null = live?.socket ?? null;

  // The state of the connection is read straight from the socket. The same server connection is often already
  // open for the app's presence connection (Socket.IO shares it), so this socket can connect before any listener is
  // in place. Listening only to the 'connect' event would then leave the "Connection lost" notice on the screen
  // although the connection works.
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
    live?.open();
    return live?.close;
  }, [live]);

  return { socket, connected };
}
