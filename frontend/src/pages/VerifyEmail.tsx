import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import BowlLogo from '../components/BowlLogo';
import { verifyEmail } from '../api/auth';
import './Auth.css';

type State = { status: 'loading' } | { status: 'done'; email: string } | { status: 'error'; message: string };

// The page that the verification link in the e-mail leads to. The link works without a login, because it can
// be opened on another device than the one where the address was added.
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<State>(() => token ? { status: 'loading' } : { status: 'error', message: 'The link is not valid.' });
  // The link works only once: the double call in development mode must not use it up a second time
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    verifyEmail(token)
      .then(res => setState({ status: 'done', email: res.email }))
      .catch(err => setState({ status: 'error', message: err instanceof Error ? err.message : 'Something went wrong' }));
  }, [token]);

  return (
    <main className="auth-page">
      <BowlLogo size={40} />
      <div className="card auth-card" aria-live="polite">
        {state.status === 'loading' && <h1 className="auth-title">Confirming…</h1>}
        {state.status === 'done' && (
          <>
            <h1 className="auth-title">Email confirmed</h1>
            <p className="muted">The address <b>{state.email}</b> now belongs to your account, and you can use it for resetting your password.</p>
            <Link className="btn btn-primary btn-block" to="/games">Let’s play</Link>
          </>
        )}
        {state.status === 'error' && (
          <>
            <h1 className="auth-title">The confirmation failed</h1>
            <p className="alert alert-danger" role="alert">{state.message}</p>
            <Link className="btn btn-secondary btn-block" to="/profile">To your profile</Link>
          </>
        )}
      </div>
    </main>
  );
}
