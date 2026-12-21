import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { readStored, writeStored } from './authStorage';
import { getMyProfile } from '../api/profile';
import { refreshToken } from '../api/auth';
import { AuthError } from '../api/games';
import { tokenIssuedAt } from './tokenAge';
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
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Tunniste kelpaa palvelimella 7 päivää. Yli vuorokauden vanha tunniste vaihdetaan uuteen, kun
// sovellus on auki, joten aktiivinen käyttäjä ei kirjaudu ulos mutta viikon tauko vaatii kirjautumisen.
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 60 * 60 * 1000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => readStored('token'));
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
    writeStored('token', newToken);
    writeStored('user', JSON.stringify(newUser));
  }

  // Vanhasta osoitteesta siirretyn kirjautumisen mukana ei tule profiilikuvaa (ei mahdu osoitteeseen),
  // joten se haetaan kerran profiilista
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
      writeStored('user', JSON.stringify(next));
    }).catch(() => { /* kuva päivittyy myöhemmin profiilissa */ });
  }, [token]);

  // useCallback: logout on efektien riippuvuutena (Room), joten sen pitää pysyä samana renderöintien välillä
  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    writeStored('token', null);
    writeStored('user', null);
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let inFlight = false;
    const check = () => {
      if (inFlight || document.visibilityState !== 'visible') return;
      const issuedAt = tokenIssuedAt(token);
      if (issuedAt === null || Date.now() - issuedAt < REFRESH_AFTER_MS) return;
      inFlight = true;
      refreshToken(token)
        .then(next => {
          if (cancelled) return;
          // Socketit lukevat tunnisteen tallennuksesta yhdistäessään, joten avoimet pelit jatkuvat
          writeStored('token', next);
          setToken(next);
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
    <AuthContext.Provider value={{ user, token, setAuth, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- hook kuuluu samaan tiedostoon kuin Provider
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth pitää käyttää AuthProviderin sisällä');
  return context;
}
