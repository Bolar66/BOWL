import { useState } from 'react';
import BowlLogo from '../components/BowlLogo';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { resetPassword } from '../api/auth';
import './Auth.css';

// The page that the reset link in the e-mail leads to: setting a new password
export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) { setError('The passwords don’t match'); return; }
    setError('');
    setLoading(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <BowlLogo size={40} />
      <div className="card auth-card">
        {done ? (
          <>
            <h1 className="auth-title">Password changed</h1>
            <p className="muted">You can now log in with the new password.</p>
            <button className="btn btn-primary btn-block" onClick={() => navigate('/login')}>Log in</button>
          </>
        ) : !token ? (
          <>
            <h1 className="auth-title">The link is not valid</h1>
            <p className="muted">Ask for a new reset link on the login page.</p>
            <Link className="btn btn-secondary btn-block" to="/login">To the login page</Link>
          </>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            <h1 className="auth-title">New password</h1>
            <label className="field">
              <span className="field-label">New password</span>
              <input className="input" type="password" autoComplete="new-password" placeholder="at least 8 characters"
                value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8}
                // The page has only the field for the new password, so having the cursor ready helps keyboard
                // users
                // eslint-disable-next-line jsx-a11y-x/no-autofocus
                autoFocus />
            </label>
            <label className="field">
              <span className="field-label">Repeat the password</span>
              <input className="input" type="password" autoComplete="new-password"
                value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
            </label>
            {error && <p className="alert alert-danger" role="alert">{error}</p>}
            <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
              {loading ? 'Saving…' : 'Set password'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
