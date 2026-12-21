import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { setMusic } from './constants/music';
import { AuthProvider, useAuth } from './context/AuthContext';
import Register from './pages/Register';
import Login from './pages/Login';
import Lobby from './pages/Lobby';
import GameHub from './pages/GameHub';
import Room from './pages/Room';
import Profile from './pages/Profile';
import Privacy from './pages/Privacy';
import About from './pages/About';
import ResetPassword from './pages/ResetPassword';
import ErrorBoundary from './components/ErrorBoundary';
import ServerWake from './components/ServerWake';
import { PresenceProvider } from './context/PresenceContext';
import Friends from './pages/Friends';
import PlayerProfile from './pages/PlayerProfile';
import FlagMenu from './pages/FlagMenu';
import FlagRoom from './pages/FlagRoom';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const location = useLocation();
  // Muistetaan minne oltiin menossa (esim. kaverin jakama huonelinkki). Omaa profiilia ei muisteta:
  // sieltä kirjaudutaan ulos ja poistetaan tili, eikä uuden kirjautumisen kuulu palata sinne.
  const from = location.pathname === '/profile' ? undefined : location.pathname;
  return token ? <>{children}</> : <Navigate to="/login" replace state={{ from }} />;
}

function AppRoutes() {
  const location = useLocation();
  // Valikoissa soi rauhallinen musiikki; pelihuone vaihtaa itse pelimusiikkiin
  useEffect(() => {
    if (!location.pathname.startsWith('/room/') && !/^\/lippu\/./.test(location.pathname)) setMusic('menu');
  }, [location.pathname]);

  return (
    <Routes>
      <Route path="/register" element={<Register />} />
      <Route path="/login" element={<Login />} />
      <Route
        path="/pelit"
        element={
          <ProtectedRoute>
            <GameHub />
          </ProtectedRoute>
        }
      />
      {/* Vanhat linkit (/lobby) ohjataan KPSL:n aulaan */}
      <Route path="/lobby" element={<Navigate to="/kpsl" replace />} />
      <Route
        path="/kpsl"
        element={
          <ProtectedRoute>
            <Lobby />
          </ProtectedRoute>
        }
      />
      <Route
        path="/room/:roomCode"
        element={
          <ProtectedRoute>
            <Room />
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <Profile />
          </ProtectedRoute>
        }
      />
      <Route
        path="/lippu"
        element={
          <ProtectedRoute>
            <FlagMenu />
          </ProtectedRoute>
        }
      />
      <Route
        path="/lippu/:roomCode"
        element={
          <ProtectedRoute>
            <FlagRoom />
          </ProtectedRoute>
        }
      />
      <Route
        path="/kaverit"
        element={
          <ProtectedRoute>
            <Friends />
          </ProtectedRoute>
        }
      />
      <Route
        path="/pelaaja/:userId"
        element={
          <ProtectedRoute>
            <PlayerProfile />
          </ProtectedRoute>
        }
      />
      <Route path="/tietosuoja" element={<Privacy />} />
      <Route path="/tietoa" element={<About />} />
      <Route path="/palauta" element={<ResetPassword />} />
      <Route path="*" element={<Navigate to="/login" />} />
    </Routes>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <PresenceProvider>
            <AppRoutes />
          </PresenceProvider>
          <ServerWake />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;