import { useState } from 'react';
import Icon from './Icon';
import Modal from './Modal';
import { useAuth } from '../context/AuthContext';
import { enablePush, markPushPrompted } from '../constants/push';

// Asked once on the friends page, when there is a friend who could send an invite. The phone shows its own permission dialog only after a tap, so notifications
// cannot be turned on without asking.
export default function PushPrompt({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function close() {
    markPushPrompted();
    onClose();
  }

  async function allow() {
    if (!token) return;
    setBusy(true);
    setError('');
    try {
      await enablePush(token);
      close();
    } catch (err) {
      markPushPrompted();
      setError(err instanceof Error ? err.message : 'Turning on notifications failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} label="Notifications" onBackdrop={close}>
      <div className="push-prompt">
        <span className="token-art"><Icon name="bell" size={42} /></span>
        <h2 className="sheet-title">Allow notifications</h2>
        <p className="sheet-sub">You’ll hear about it when a friend invites you to a game or sends a friend request, even if BOWL is closed.</p>
        <p className="faint push-prompt-note">You can turn notifications off at any time on the Friends page.</p>
        {error && <p className="alert alert-warn">{error}</p>}
        <div className="sheet-actions">
          {error
            ? <button className="btn btn-primary btn-block" onClick={close}>Got it</button>
            : <button className="btn btn-primary btn-block" onClick={allow} disabled={busy}>{busy ? 'One moment…' : 'Allow notifications'}</button>}
          {!error && <button className="btn btn-ghost btn-block" onClick={close}>Not now</button>}
        </div>
      </div>
    </Modal>
  );
}
