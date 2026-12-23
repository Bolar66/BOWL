import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from './AuthContext';
import { connectPresence } from './presenceConnection';
import { getFriends, type FriendUser } from '../api/friends';
import Avatar from '../components/Avatar';
import { sfx } from '../constants/sound';
import { syncPushSubscription } from '../constants/push';
import { isRoomPath } from '../constants/roomPath';
import Icon from '../components/Icon';

type Toast =
  | { id: number; kind: 'invite'; from: FriendUser; roomCode: string; game: string; path: string }
  | { id: number; kind: 'request'; from: FriendUser }
  | { id: number; kind: 'accepted'; from: FriendUser };

interface PresenceContextType {
  // The number of received friend requests for the badge in the top bar
  incomingCount: number;
  // Goes up whenever the friend list may have changed; the Friends page then fetches the list again
  version: number;
  refresh: () => void;
}

const PresenceContext = createContext<PresenceContextType>({ incomingCount: 0, version: 0, refresh: () => {} });
const TOAST_MS = { invite: 20_000, request: 8_000, accepted: 6_000 };
let nextToastId = 1;

// The app-wide connection: tells the server that you are online, and shows game invites and friend requests
// in any view
export function PresenceProvider({ children }: { children: ReactNode }) {
  const { token, logout } = useAuth();
  const signedIn = !!token;
  const [incomingCount, setIncomingCount] = useState(0);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const navigate = useNavigate();
  const location = useLocation();

  const refresh = useCallback(() => setVersion(v => v + 1), []);

  // The number of requests is fetched whenever the list may have changed
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getFriends(token)
      .then(lists => { if (!cancelled) setIncomingCount(lists.incoming.length); })
      .catch(() => { /* a guest account or a network error: no badge */ });
    return () => { cancelled = true; };
  }, [token, version]);

  const pushToast = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = nextToastId++;
    setToasts(prev => [...prev.filter(t => !(t.kind === toast.kind && t.from.id === toast.from.id)), { ...toast, id } as Toast]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), TOAST_MS[toast.kind]);
    sfx.chat();
  }, []);

  // The notification subscription of the device follows the logged-in user
  useEffect(() => {
    if (token) syncPushSubscription(token).catch(() => {});
  }, [token]);

  const connection = useRef<ReturnType<typeof connectPresence> | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    connection.current = connectPresence();
    const { socket } = connection.current;
    socket.on('friends:request', ({ from }: { from: FriendUser }) => { refresh(); pushToast({ kind: 'request', from }); });
    socket.on('friends:accepted', ({ by }: { by: FriendUser }) => { refresh(); pushToast({ kind: 'accepted', from: by }); });
    socket.on('friends:changed', refresh);
    socket.on('invite', (data: { from: FriendUser; roomCode: string; game: string; path: string }) => pushToast({ kind: 'invite', ...data }));
    socket.on('connect_error', (err: Error) => { if (err.message === 'Invalid token') logout(); });
    return () => { connection.current = null; socket.disconnect(); };
  }, [signedIn, refresh, pushToast, logout]);
  useEffect(() => { connection.current?.onNewLogin(); }, [token]);

  function dismiss(id: number) {
    setToasts(prev => prev.filter(t => t.id !== id));
  }

  function open(toast: Toast) {
    dismiss(toast.id);
    navigate(toast.kind === 'invite' ? toast.path : '/friends');
  }

  // An invite to the room the user is already in is not shown. A friend request is not shown on the friends
  // page, because it is in the list there (and would otherwise stay on the screen after it was accepted).
  const inRoom = isRoomPath(location.pathname);
  const visible = toasts.filter(t =>
    !(t.kind === 'invite' && location.pathname === t.path) &&
    !(t.kind === 'request' && location.pathname === '/friends')
  );

  return (
    <PresenceContext.Provider value={{ incomingCount: token ? incomingCount : 0, version, refresh }}>
      {children}
      <div className="toast-stack" aria-live="polite">
        <AnimatePresence>
          {visible.map(t => (
            <motion.div
              key={t.id}
              className={`toast ${t.kind}`}
              initial={{ opacity: 0, y: -24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              role="status"
            >
              <Avatar player={{ userId: t.from.id, ...t.from }} size={38} />
              <div className="toast-text">
                {t.kind === 'invite' && <><b>{t.from.username}</b> invites you to play<span>{t.game}{inRoom && '. Joining takes you out of this room.'}</span></>}
                {t.kind === 'request' && <><b>{t.from.username}</b> wants to be your friend</>}
                {t.kind === 'accepted' && <><b>{t.from.username}</b> accepted your friend request</>}
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => open(t)}>
                {t.kind === 'invite' ? 'Join' : 'Show'}
              </button>
              <button className="toast-close" onClick={() => dismiss(t.id)} aria-label="Close the notification"><Icon name="cross" size={18} /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </PresenceContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs in the same file as the Provider
export function usePresence() {
  return useContext(PresenceContext);
}
