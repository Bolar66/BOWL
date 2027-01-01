import { Fragment, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { setMusic } from './constants/music';
import { AuthProvider, useAuth } from './context/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';
import ServerUpdate from './components/ServerUpdate';
import ServerWake from './components/ServerWake';
import { PresenceProvider } from './context/PresenceContext';
import { isRoomPath } from './constants/roomPath';
import { lazyPage, type LazyPage } from './offline/lazyPage';
import PageLoading from './offline/PageLoading';
import { savesData } from './offline/ready';
import XRayKey from './xray/XRayKey';

// Pages are loaded only when they are opened: the first load has only the shell of the app and the page being
// opened, and e.g. the game rooms with their animations are fetched when a game is entered.
const Register = lazyPage(() => import('./pages/Register'));
const Login = lazyPage(() => import('./pages/Login'));
const Lobby = lazyPage(() => import('./pages/Lobby'));
const GameHub = lazyPage(() => import('./pages/GameHub'));
const Practice = lazyPage(() => import('./pages/Practice'));
const Daily = lazyPage(() => import('./pages/Daily'));
const Room = lazyPage(() => import('./pages/Room'));
const Profile = lazyPage(() => import('./pages/Profile'));
const PuppetEditor = lazyPage(() => import('./pages/PuppetEditor'));
const Privacy = lazyPage(() => import('./pages/Privacy'));
const About = lazyPage(() => import('./pages/About'));
const ResetPassword = lazyPage(() => import('./pages/ResetPassword'));
const VerifyEmail = lazyPage(() => import('./pages/VerifyEmail'));
const Friends = lazyPage(() => import('./pages/Friends'));
const PlayerProfile = lazyPage(() => import('./pages/PlayerProfile'));
const FlagMenu = lazyPage(() => import('./pages/FlagMenu'));
const FlagRoom = lazyPage(() => import('./pages/FlagRoom'));
const TriviaMenu = lazyPage(() => import('./pages/TriviaMenu'));
const TriviaRoom = lazyPage(() => import('./pages/TriviaRoom'));
const ShuffleboardMenu = lazyPage(() => import('./pages/ShuffleboardMenu'));
const ShuffleboardRoom = lazyPage(() => import('./pages/ShuffleboardRoom'));
const Knockout = lazyPage(() => import('./pages/Knockout'));
const LastCardMenu = lazyPage(() => import('./pages/LastCardMenu'));
const FiftyTwoMenu = lazyPage(() => import('./pages/FiftyTwoMenu'));
const CardTable = lazyPage(() => import('./pages/CardTable'));
const LastCard = lazyPage(() => import('./pages/LastCard'));
const FiftyTwo = lazyPage(() => import('./pages/FiftyTwo'));
const HoldemMenu = lazyPage(() => import('./pages/HoldemMenu'));
const Holdem = lazyPage(() => import('./pages/Holdem'));

// The pages that a player opens next. They are small, and they are loaded beforehand so that a tap opens them at once.
const MENUS = [GameHub, Lobby, FlagMenu, TriviaMenu, ShuffleboardMenu, CardTable, LastCardMenu, FiftyTwoMenu, HoldemMenu, Daily, Friends, Profile, PuppetEditor];
// The room of a game is loaded on the front page of the game
const ROOMS: Record<string, LazyPage[]> = {
  '/rps': [Room, Knockout, Practice], '/flag-quiz': [FlagRoom], '/trivia': [TriviaRoom], '/shuffleboard': [ShuffleboardRoom],
  '/last-card': [LastCard], '/fifty-two': [FiftyTwo], '/holdem': [Holdem],
};
// The page that was opened comes first
const PREPARE_AFTER_MS = 400;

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
  const { token } = useAuth();
  const signedIn = !!token;
  useEffect(() => {
    if (savesData()) return;
    // The front page comes after signing in
    const next = signedIn ? [...ROOMS[location.pathname] ?? [], ...MENUS] : [GameHub];
    const timer = setTimeout(() => next.forEach(page => page.prepare()), PREPARE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [signedIn, location.pathname]);
  // The menus have calm music; a game room switches to the game music by itself
  useEffect(() => {
    if (!isRoomPath(location.pathname)) setMusic('menu');
  }, [location.pathname]);

  return (
    <Suspense fallback={<PageLoading />}>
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
          path="/puppet"
          element={
            <ProtectedRoute>
              <PuppetEditor />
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
          path="/knockout/:roomCode"
          element={
            <ProtectedRoute>
              <OneRoom><Knockout /></OneRoom>
            </ProtectedRoute>
          }
        />
        <Route
          path="/cards"
          element={
            <ProtectedRoute>
              <CardTable />
            </ProtectedRoute>
          }
        />
        <Route
          path="/last-card"
          element={
            <ProtectedRoute>
              <LastCardMenu />
            </ProtectedRoute>
          }
        />
        <Route
          path="/last-card/:roomCode"
          element={
            <ProtectedRoute>
              <OneRoom><LastCard /></OneRoom>
            </ProtectedRoute>
          }
        />
        <Route
          path="/fifty-two"
          element={
            <ProtectedRoute>
              <FiftyTwoMenu />
            </ProtectedRoute>
          }
        />
        <Route
          path="/fifty-two/:roomCode"
          element={
            <ProtectedRoute>
              <OneRoom><FiftyTwo /></OneRoom>
            </ProtectedRoute>
          }
        />
        <Route
          path="/holdem"
          element={
            <ProtectedRoute>
              <HoldemMenu />
            </ProtectedRoute>
          }
        />
        <Route
          path="/holdem/:roomCode"
          element={
            <ProtectedRoute>
              <OneRoom><Holdem /></OneRoom>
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
        {/* Without transitions. With them the old page would stay until the new one has been loaded, and a tap would seem to do nothing. */}
        <BrowserRouter useTransitions={false}>
          <PresenceProvider>
            <AppRoutes />
          </PresenceProvider>
          <ServerWake />
          <ServerUpdate />
          <XRayKey />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;