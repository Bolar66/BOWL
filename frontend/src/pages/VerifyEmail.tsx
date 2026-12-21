import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import BowlLogo from '../components/BowlLogo';
import { verifyEmail } from '../api/auth';
import './Auth.css';

type State = { status: 'loading' } | { status: 'done'; email: string } | { status: 'error'; message: string };

// Sivu, jolle sähköpostin vahvistuslinkki ohjaa. Linkki toimii ilman kirjautumista, koska sen voi
// avata eri laitteella kuin sillä, jolla osoite lisättiin.
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<State>(() => token ? { status: 'loading' } : { status: 'error', message: 'Linkki on virheellinen.' });
  // Linkki toimii vain kerran: kehitystilan tuplakutsu ei saa kuluttaa sitä toiseen kertaan
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    verifyEmail(token)
      .then(res => setState({ status: 'done', email: res.email }))
      .catch(err => setState({ status: 'error', message: err instanceof Error ? err.message : 'Jokin meni pieleen' }));
  }, [token]);

  return (
    <div className="auth-page">
      <BowlLogo size={40} />
      <div className="card auth-card" aria-live="polite">
        {state.status === 'loading' && <h1 className="auth-title">Vahvistetaan…</h1>}
        {state.status === 'done' && (
          <>
            <h1 className="auth-title">Sähköposti vahvistettu</h1>
            <p className="muted">Osoite <b>{state.email}</b> on nyt liitetty tunnukseesi, ja voit käyttää sitä salasanan palautukseen.</p>
            <Link className="btn btn-primary btn-block" to="/pelit">Pelaamaan</Link>
          </>
        )}
        {state.status === 'error' && (
          <>
            <h1 className="auth-title">Vahvistus ei onnistunut</h1>
            <p className="alert alert-danger" role="alert">{state.message}</p>
            <Link className="btn btn-secondary btn-block" to="/profile">Profiiliin</Link>
          </>
        )}
      </div>
    </div>
  );
}
