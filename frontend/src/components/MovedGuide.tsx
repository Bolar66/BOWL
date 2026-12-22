import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';
import Modal from './Modal';
import { useAuth } from '../context/AuthContext';
import { getMyProfile } from '../api/profile';
import { canPromptInstall, isIos, isStandalone, onInstallChange, promptInstall } from '../constants/install';
import { currentSubscription, enablePush, markPushPrompted, pushSupport } from '../constants/push';
import { markMovedGuideSeen } from '../constants/movedGuide';

type PushState = 'idle' | 'busy' | 'done';

// A guide shown once to those who came from the old address: the new address, the home screen and
// notifications. The login and settings have already moved, but installs and notifications belong to one
// address.
export default function MovedGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { token } = useAuth();
  const [, rerender] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [push, setPush] = useState<PushState>('idle');
  const [pushError, setPushError] = useState('');

  useEffect(() => onInstallChange(() => rerender(n => n + 1)), []);

  useEffect(() => {
    if (!open || !token) return;
    let cancelled = false;
    getMyProfile(token).then(d => { if (!cancelled) setIsGuest(d.profile.isGuest); }).catch(() => {});
    currentSubscription().then(s => { if (!cancelled && s && Notification.permission === 'granted') setPush('done'); }).catch(() => {});
    return () => { cancelled = true; };
  }, [open, token]);

  const address = window.location.host;
  const ios = isIos();
  const standalone = isStandalone();
  const mobile = ios || /Android/i.test(navigator.userAgent);
  const support = pushSupport();

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* no clipboard: the address is shown as text */ }
  }

  async function allowPush() {
    if (!token) return;
    setPush('busy');
    setPushError('');
    try {
      await enablePush(token);
      setPush('done');
    } catch (err) {
      setPush('idle');
      setPushError(err instanceof Error ? err.message : 'Turning on notifications failed');
    }
  }

  function close() {
    markMovedGuideSeen();
    // This time the guide replaces the separate question about notifications
    markPushPrompted();
    onClose();
  }

  return (
    <Modal open={open} label="BOWL has moved" onBackdrop={close}>
      <div className="moved-guide">
        <span className="token-art"><Icon name="home" size={42} /></span>
        <h2 className="sheet-title">BOWL has moved to a new address</h2>
        <p className="sheet-sub">You’re still logged in, and your stats are safe. The new address opens at once, so you no longer wait on an empty page while the server wakes up.</p>

        <ol className="moved-steps">
          {isGuest && (
            <li>
              <span className="moved-num" aria-hidden="true" />
              <div>
                <b>Save your account</b>
                <p>You’re playing as a guest. Add a password, and you can use your account on any device, also in the home screen app.</p>
                <Link to="/profile" className="btn btn-secondary btn-sm" onClick={close}>Add a password</Link>
              </div>
            </li>
          )}

          <li>
            <span className="moved-num" aria-hidden="true" />
            <div>
              <b>New address</b>
              <p><span className="moved-address">{address}</span> is the one to bookmark and share with friends.</p>
              <button className="btn btn-secondary btn-sm" onClick={copyLink}>{copied ? 'Copied' : 'Copy the link'}</button>
            </div>
          </li>

          {mobile && (
            <li>
              <span className="moved-num" aria-hidden="true" />
              <div>
                <b>Add BOWL to your home screen</b>
                {standalone ? (
                  <p><Icon name="check" size={16} className="inline-check" />BOWL is already on your home screen. Remove the old BOWL icon if you still have it.</p>
                ) : (
                  <>
                    <p>First remove the old BOWL icon, because it opens the old address.{' '}
                      {ios ? 'Then tap Share in Safari and choose “Add to Home Screen”.' : canPromptInstall() ? '' : 'Then add BOWL from the browser menu with “Add to Home screen”.'}
                    </p>
                    {!ios && canPromptInstall() && <button className="btn btn-secondary btn-sm" onClick={promptInstall}>Install</button>}
                  </>
                )}
              </div>
            </li>
          )}

          {(support === 'supported' || support === 'needs-install') && (
            <li>
              <span className="moved-num" aria-hidden="true" />
              <div>
                <b>Notifications of invites</b>
                {support === 'needs-install' ? (
                  <p>Open BOWL from the home screen and turn on notifications at the bottom of the Friends page. On an iPhone they work only in the home screen app.</p>
                ) : push === 'done' ? (
                  <p><Icon name="check" size={16} className="inline-check" />Notifications are on.</p>
                ) : (
                  <>
                    <p>Notifications have to be turned on again at the new address.</p>
                    {pushError && <p className="alert alert-warn">{pushError}</p>}
                    <button className="btn btn-secondary btn-sm" onClick={allowPush} disabled={push === 'busy'}>{push === 'busy' ? 'One moment…' : 'Turn on notifications'}</button>
                  </>
                )}
              </div>
            </li>
          )}
        </ol>

        <div className="sheet-actions">
          <button className="btn btn-primary btn-block" onClick={close}>Got it!</button>
        </div>
      </div>
    </Modal>
  );
}
