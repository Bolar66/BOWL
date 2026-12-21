import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { setMusic } from './constants/music';
import { AuthProvider, useAuth } from './context/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';
import ServerWake from './components/ServerWake';
import { PresenceProvider } from './context/PresenceContext';

// Pages are loaded only when they are opened: the first load has only the shell of the app and the page being
// opened, and e.g. the game rooms with their animations are fetched when a game is entered.
const Register = lazy(() => import('./pages/Register'));
const Login = lazy(() => import('./pages/Login'));
const Lobby = lazy(() => import('./pages/Lobby'));
const GameHub = lazy(() => import('./pages/GameHub'));
const Room = lazy(() => import('./pages/Room'));
const Profile = lazy(() => import('./pages/Profile'));
const Privacy = lazy(() => import('./pages/Privacy'));
const About = lazy(() => import('./pages/About'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'));
const Friends = lazy(() => import('./pages/Friends'));
const PlayerProfile = lazy(() => import('./pages/PlayerProfile'));
const FlagMenu = lazy(() => import('./pages/FlagMenu'));
const FlagRoom = lazy(() => import('./pages/FlagRoom'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const location = useLocation();
  // Remembers where the user was going (e.g. a room link shared by a friend). The own profile is not
  // remembered: that is where people log out and delete their account, and a new login should not lead back
  // there.
  const from = location.pathname === '/profile' ? undefined : location.pathname;
  return token ? <>{children}</> : <Navigate to="/login" replace state={{ from }} />;
}

function AppRoutes() {
  const location = useLocation();
  // The menus have calm music; a game room switches to the game music by itself
  useEffect(() => {
    if (!location.pathname.startsWith('/room/') && !/^\/lippu\/./.test(location.pathname)) setMusic('menu');
  }, [location.pathname]);

  return (
    // Keeps the background colour in place while the code of the page loads (usually less than a second)
    <Suspense fallback={<div className="lobby-page" aria-busy="true" />}>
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
        {/* Old links (/lobby) lead to the KPSL lobby */}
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
        <Route path="/vahvista" element={<VerifyEmail />} />
        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>
    </Suspense>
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