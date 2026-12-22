import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../constants/push';

// The notification setting on the Friends page: game invites and friend requests as notifications on the
// phone
export default function PushToggle() {
  const { token } = useAuth();
  const support = pushSupport();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (support !== 'supported') return;
    currentSubscription().then(sub => setEnabled(!!sub && Notification.permission === 'granted')).catch(() => setEnabled(false));
  }, [support]);

  async function toggle() {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      if (enabled) { await disablePush(token); setEnabled(false); }
      else { await enablePush(token); setEnabled(true); }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Changing the notifications failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card push-card">
      <div className="section-head"><h2>Notifications</h2></div>
      <p className="muted push-text">You’ll hear about it when a friend invites you to a game, sends a friend request or accepts yours.</p>
      {support === 'supported' && (
        <button className="btn btn-secondary btn-block" onClick={toggle} disabled={busy || enabled === null}>
          {busy ? 'One moment…' : enabled ? 'Turn off notifications' : 'Turn on notifications'}
        </button>
      )}
      {support === 'needs-install' && (
        <p className="alert alert-warn">On an iPhone notifications work when BOWL is on the home screen. Add it from the Share menu in Safari and open the game from the home screen.</p>
      )}
      {support === 'unsupported' && <p className="alert alert-warn">This browser does not support notifications.</p>}
      {support === 'dev' && <p className="faint push-text">Notifications work in the published version.</p>}
      {error && <p className="alert alert-danger" role="alert">{error}</p>}
    </section>
  );
}
