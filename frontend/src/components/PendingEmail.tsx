import { useState } from 'react';
import { AuthError } from '../api/request';
import { resendVerification } from '../api/profile';

// An address that waits for its confirmation link to be opened: the message may be late, in the spam folder or sent to a
// mistyped address
export default function PendingEmail({ email, token, onChange, onLogout }: {
  email: string; token: string; onChange: () => void; onLogout: () => void;
}) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  async function sendAgain() {
    setState('sending');
    setError('');
    try {
      await resendVerification(token);
      setState('sent');
    } catch (err) {
      if (err instanceof AuthError) { onLogout(); return; }
      setState('idle');
      setError(err instanceof Error ? err.message : 'Sending the link failed');
    }
  }

  return (
    <section className="card guest-card" aria-label="Confirm your email">
      <h2>Confirm your email</h2>
      <p className="muted" role="status">
        {state === 'sent' ? 'A new link is on its way to' : 'Open the link that we sent to'} <b>{email}</b>. If you can’t find the message, look in the spam folder.
      </p>
      {error && <p className="alert alert-danger" role="alert">{error}</p>}
      <div className="pending-email-actions">
        <button className="btn btn-secondary btn-sm" onClick={sendAgain} disabled={state !== 'idle'}>
          {state === 'idle' ? 'Send again' : state === 'sending' ? 'Sending…' : 'Sent'}
        </button>
        <button className="btn btn-secondary btn-sm" onClick={onChange}>Change the address</button>
      </div>
    </section>
  );
}
