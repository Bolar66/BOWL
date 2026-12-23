import { useEffect, useState } from 'react';
import BowlArt from './BowlArt';
import Icon from './Icon';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { login, playAsGuest, register, requestPasswordReset } from '../api/auth';
import { isRoomPath } from '../constants/roomPath';
import { markWhatsNewSeen } from '../constants/whatsNew';
import { useAuth } from '../context/AuthContext';
import '../pages/Auth.css';

type AuthMode = 'guest' | 'login' | 'register' | 'forgot';

interface AuthFormProps {
  initialMode: AuthMode;
}

const MODE_TABS: { value: AuthMode; label: string }[] = [
  { value: 'guest', label: 'Play now' },
  { value: 'login', label: 'Log in' },
  { value: 'register', label: 'Sign up' },
];

// The shared base for playing as a guest, logging in and signing up
export default function AuthForm({ initialMode }: AuthFormProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { token, setAuth } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // If the user opened a room link without being logged in, go back to it after the login
  const from = (location.state as { from?: string } | null)?.from || '/games';
  const comingToRoom = isRoomPath(from);

  useEffect(() => {
    if (token) navigate(from, { replace: true });
  }, [token, navigate, from]);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError('');
    setNotice('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const name = username.trim();
      if (mode === 'forgot') {
        const result = await requestPasswordReset(name);
        setNotice(result.message);
        return;
      }
      const data = mode === 'guest'
        ? await playAsGuest(name)
        : mode === 'login' ? await login(name, password) : await register(name, password, email.trim());
      // Someone who has just joined has no use for a list of what is new
      if (mode === 'guest' || mode === 'register') markWhatsNewSeen();
      setAuth(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  const submitLabel = mode === 'guest' ? (comingToRoom ? 'Join the game' : 'Play')
    : mode === 'login' ? 'Log in'
    : mode === 'forgot' ? 'Send a reset link'
    : 'Sign up';

  // The form for a forgotten password has a heading of its own
  const Name = mode === 'forgot' ? 'div' : 'h1';

  return (
    <main className={`auth-page login mode-${mode}`}>
      <div className="auth-hero">
        <BowlArt pieces="all" drop />
        <Name className="wordmark">BOWL</Name>
        <p className="auth-tagline">
          {comingToRoom ? 'You’ve been invited to a game! Choose a nickname to join in.' : 'Games with friends, in real time.'}
        </p>
      </div>

      <div className="auth-panel">
      <div className="card auth-card">
        {mode === 'forgot' ? (
          <div>
            <h1 className="auth-title">Forgot your password?</h1>
            <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>
              Enter your username or email. If the account has an email address, we’ll send a link to it for setting a new password.
            </p>
          </div>
        ) : (
        <div className="seg" role="tablist">
          {MODE_TABS.map(t => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={mode === t.value}
              className={mode === t.value ? 'active' : ''}
              onClick={() => switchMode(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field">
            <span className="field-label">
              {mode === 'guest' ? 'Nickname' : mode === 'forgot' ? 'Username or email' : 'Username'}
            </span>
            <input
              className="input"
              autoComplete={mode === 'guest' ? 'nickname' : 'username'}
              autoCapitalize="off"
              maxLength={mode === 'forgot' ? 254 : 20}
              placeholder={mode === 'guest' ? 'The name others will see' : mode === 'register' ? '3–20 characters' : 'your username'}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              // This field is the only main task on the page, so having the cursor ready helps keyboard users
              // eslint-disable-next-line jsx-a11y-x/no-autofocus
              autoFocus
            />
          </label>
          {mode === 'register' && (
            <label className="field">
              <span className="field-label">Email <span className="faint">(optional)</span></span>
              <input
                className="input"
                type="email"
                autoComplete="email"
                placeholder="in case you forget your password"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          )}
          {(mode === 'login' || mode === 'register') && (
            <label className="field">
              <span className="field-label">Password</span>
              <input
                className="input"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'login' ? '••••••' : 'at least 8 characters'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
          )}
          {mode === 'login' && (
            <button type="button" className="text-link" onClick={() => switchMode('forgot')}>Forgot your password?</button>
          )}
          {error && <p className="alert alert-danger" role="alert">{error}</p>}
          {notice && <p className="alert alert-success" role="status">{notice}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'One moment…' : submitLabel}
          </button>
        </form>
        {mode === 'forgot' ? (
          <button type="button" className="text-link center" onClick={() => switchMode('login')}><Icon name="back" size={16} /> Back to login</button>
        ) : (
          <p className="auth-switch">
            {mode === 'guest'
              ? 'No password needed. With an account your stats follow you to other devices.'
              : 'With an account you can log in on any device.'}
          </p>
        )}
      </div>
      <p className="legal-note">
        By continuing you accept that your name and game data are stored to run the game.{' '}
        <Link to="/privacy">Privacy</Link> <Link to="/about">Terms</Link>
      </p>
      </div>
    </main>
  );
}
