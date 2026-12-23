import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { changeLogin, keepLoginInTab, readStored, storeLogin } from './authStorage';
import { getMyProfile } from '../api/profile';
import { endLogin, refreshToken } from '../api/auth';
import { AuthError } from '../api/request';
import { shouldRenew } from './tokenAge';
import { HANDOFF_SYNC_KEY } from '../constants/handoff';

export interface User {
  id: number;
  username: string;
  avatarEmoji?: string | null;
  avatarColor?: string | null;
  avatarImage?: string | null;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  setAuth: (token: string, user: User) => void;
  // Forgets the login on this device, when the server has already ended it
  logout: () => void;
  // The player logs out: the login ends on the server too
  signOut: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// While the app is open, an old token is exchanged for a new one (tokenAge.ts)
const CHECK_EVERY_MS = 60 * 60 * 1000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => { keepLoginInTab(); return readStored('token'); });
  const [user, setUser] = useState<User | null>(() => {
    const stored = readStored('user');
    try {
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  function setAuth(newToken: string, newUser: User) {
    setToken(newToken);
    setUser(newUser);
    storeLogin(newToken, newUser);
  }

  // A login moved from the old address comes without the profile picture (it does not fit in the address), so
  // it is fetched once from the profile
  useEffect(() => {
    if (!token) return;
    try {
      if (!sessionStorage.getItem(HANDOFF_SYNC_KEY)) return;
      sessionStorage.removeItem(HANDOFF_SYNC_KEY);
    } catch { return; }
    getMyProfile(token).then(({ profile }) => {
      const stored = readStored('user');
      if (!stored || !profile.avatarImage) return;
      const next: User = { ...JSON.parse(stored), avatarImage: profile.avatarImage };
      setUser(next);
      changeLogin({ token, user: next });
    }).catch(() => { /* the picture is updated later in the profile */ });
  }, [token]);

  // useCallback: logout is a dependency of effects (Room), so it has to stay the same between renders
  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    changeLogin(null);
  }, []);

  function signOut() {
    // Without a connection the login still ends on this device
    if (token) endLogin(token).catch(() => {});
    logout();
  }

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let inFlight = false;
    const check = () => {
      if (inFlight || document.visibilityState !== 'visible') return;
      if (!shouldRenew(token)) return;
      inFlight = true;
      refreshToken(token)
        .then(next => {
          if (cancelled) return;
          // The name in the token is the one that the games know the player by
          const renamed = (user: User): User => ({ ...user, username: next.username ?? user.username });
          const stored = readStored('user');
          // Sockets read the token from storage when they connect, so open games go on
          if (stored) changeLogin({ token: next.token, user: renamed(JSON.parse(stored)) });
          setToken(next.token);
          setUser(current => current && renamed(current));
        })
        .catch(err => { if (!cancelled && err instanceof AuthError) logout(); })
        .finally(() => { inFlight = false; });
    };
    check();
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [token, logout]);

  return (
    <AuthContext.Provider value={{ user, token, setAuth, logout, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs in the same file as the Provider
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
