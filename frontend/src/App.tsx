import { Fragment, lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { setMusic } from './constants/music';
import { AuthProvider, useAuth } from './context/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';
import ServerWake from './components/ServerWake';
import { PresenceProvider } from './context/PresenceContext';
import { isRoomPath } from './constants/roomPath';
import XRayKey from './xray/XRayKey';

// Pages are loaded only when they are opened: the first load has only the shell of the app and the page being
// opened, and e.g. the game rooms with their animations are fetched when a game is entered.
const Register = lazy(() => import('./pages/Register'));
const Login = lazy(() => import('./pages/Login'));
const Lobby = lazy(() => import('./pages/Lobby'));
const GameHub = lazy(() => import('./pages/GameHub'));
const Practice = lazy(() => import('./pages/Practice'));
const Daily = lazy(() => import('./pages/Daily'));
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
const TriviaMenu = lazy(() => import('./pages/TriviaMenu'));
const TriviaRoom = lazy(() => import('./pages/TriviaRoom'));
const ShuffleboardMenu = lazy(() => import('./pages/ShuffleboardMenu'));
const ShuffleboardRoom = lazy(() => import('./pages/ShuffleboardRoom'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const location = useLocation();
  // Remembers where the user was going (e.g. a room link shared by a friend). The own profile is not
  // remembered: that is where people log out and delete their account, and a new login should not lead back
  // there.
  const from = location.pathname === '/profile' ? undefined : location.pathname;
  return token ? <>{children}</> : <Navigate to="/login" replace state={{ from }} />;
}

// An invite leads from one room straight to another. That is a new page: the connection and the state of the first room end,
// so that the player is not in both of them.
function OneRoom({ children }: { children: React.ReactNode }) {
  return <Fragment key={useParams().roomCode}>{children}</Fragment>;
}

// The app was in Finnish until December 2026, and so were its addresses. Old links and bookmarks still work.
const OLD_ADDRESSES = new Map([
  ['pelit', 'games'], ['lobby', 'rps'], ['kpsl', 'rps'], ['lippu', 'flag-quiz'], ['kaverit', 'friends'], ['pelaaja', 'player'],
  ['tietosuoja', 'privacy'], ['tietoa', 'about'], ['palauta', 'reset-password'], ['vahvista', 'verify-email'],
]);

function UnknownAddress() {
  const { pathname, search } = useLocation();
  const [first = '', ...rest] = pathname.split('/').slice(1);
  const page = OLD_ADDRESSES.get(first);
  return <Navigate to={page ? `/${[page, ...rest].join('/')}${search}` : '/login'} replace />;
}

function AppRoutes() {
  const location = useLocation();
  // The menus have calm music; a game room switches to the game music by itself
  useEffect(() => {
    if (!isRoomPath(location.pathname)) setMusic('menu');
  }, [location.pathname]);

  return (
    // Keeps the background colour in place while the code of the page loads (usually less than a second)
    <Suspense fallback={<div className="lobby-page" aria-busy="true" />}>
      <Routes>
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route
          path="/games"
          element={
            <ProtectedRoute>
              <GameHub />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rps"
          element={
            <ProtectedRoute>
              <Lobby />
            </ProtectedRoute>
          }
        />
        <Route
          path="/daily"
          element={
            <ProtectedRoute>
              <Daily />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rps/practice"
          element={
            <ProtectedRoute>
              <Practice />
            </ProtectedRoute>
          }
        />
        <Route
          path="/room/:roomCode"
          element={
            <ProtectedRoute>
              <OneRoom><Room /></OneRoom>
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
          path="/flag-quiz"
          element={
            <ProtectedRoute>
              <FlagMenu />
            </ProtectedRoute>
          }
        />
        <Route
          path="/flag-quiz/:roomCode"
          element={
            <ProtectedRoute>
              <OneRoom><FlagRoom /></OneRoom>
            </ProtectedRoute>
          }
        />
        <Route
          path="/trivia"
          element={
            <ProtectedRoute>
              <TriviaMenu />
            </ProtectedRoute>
          }
        />
        <Route
          path="/trivia/:roomCode"
          element={
            <ProtectedRoute>
              <OneRoom><TriviaRoom /></OneRoom>
            </ProtectedRoute>
          }
        />
        <Route
          path="/shuffleboard"
          element={
            <ProtectedRoute>
              <ShuffleboardMenu />
            </ProtectedRoute>
          }
        />
        <Route
          path="/shuffleboard/:roomCode"
          element={
            <ProtectedRoute>
              <OneRoom><ShuffleboardRoom /></OneRoom>
            </ProtectedRoute>
          }
        />
        <Route
          path="/friends"
          element={
            <ProtectedRoute>
              <Friends />
            </ProtectedRoute>
          }
        />
        <Route
          path="/player/:userId"
          element={
            <ProtectedRoute>
              <PlayerProfile />
            </ProtectedRoute>
          }
        />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/about" element={<About />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="*" element={<UnknownAddress />} />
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
          <XRayKey />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;