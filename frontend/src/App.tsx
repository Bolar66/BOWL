import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { setMusic } from './constants/music';
import { AuthProvider, useAuth } from './context/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';
import ServerWake from './components/ServerWake';
import { PresenceProvider } from './context/PresenceContext';

// Sivut ladataan vasta, kun niille mennään: ensimmäinen lataus sisältää vain sovelluksen rungon
// ja avattavan sivun, ja esim. pelihuoneet animaatioineen haetaan vasta peliin tultaessa.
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
    // Taustaväri pysyy paikallaan sillä välin, kun sivun koodi latautuu (yleensä alle sekunti)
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