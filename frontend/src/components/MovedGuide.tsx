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
      setPushError(err instanceof Error ? err.message : 'Ilmoitusten käyttöönotto epäonnistui');
    }
  }

  function close() {
    markMovedGuideSeen();
    // This time the guide replaces the separate question about notifications
    markPushPrompted();
    onClose();
  }

  return (
    <Modal open={open} label="BOWL muutti" onBackdrop={close}>
      <div className="moved-guide">
        <span className="token-art"><Icon name="home" size={42} /></span>
        <h2 className="sheet-title">BOWL muutti uuteen osoitteeseen</h2>
        <p className="sheet-sub">Olet yhä kirjautuneena, ja tilastosi ovat tallessa. Uusi osoite aukeaa heti, eikä palvelimen heräämistä tarvitse odottaa tyhjän sivun kanssa.</p>

        <ol className="moved-steps">
          {isGuest && (
            <li>
              <span className="moved-num" aria-hidden="true" />
              <div>
                <b>Tallenna tilisi</b>
                <p>Pelaat vieraana. Lisää salasana, niin pääset tilillesi millä tahansa laitteella, myös kotinäytön sovelluksessa.</p>
                <Link to="/profile" className="btn btn-secondary btn-sm" onClick={close}>Lisää salasana</Link>
              </div>
            </li>
          )}

          <li>
            <span className="moved-num" aria-hidden="true" />
            <div>
              <b>Uusi osoite</b>
              <p><span className="moved-address">{address}</span> — päivitä kirjanmerkki tai jaa tämä linkki kavereille.</p>
              <button className="btn btn-secondary btn-sm" onClick={copyLink}>{copied ? 'Kopioitu' : 'Kopioi linkki'}</button>
            </div>
          </li>

          {mobile && (
            <li>
              <span className="moved-num" aria-hidden="true" />
              <div>
                <b>Lisää BOWL kotinäytölle</b>
                {standalone ? (
                  <p><Icon name="check" size={16} className="inline-check" />BOWL on jo kotinäytölläsi. Poista vanha BOWL-kuvake, jos sellainen on vielä jäljellä.</p>
                ) : (
                  <>
                    <p>Poista ensin vanha BOWL-kuvake, koska se avaa vanhan osoitteen.{' '}
                      {ios ? 'Napauta sitten Safarin Jaa-nappia ja valitse ”Lisää Koti-valikkoon”.' : canPromptInstall() ? '' : 'Lisää sitten BOWL selaimen valikosta kohdasta ”Lisää aloitusnäytölle”.'}
                    </p>
                    {!ios && canPromptInstall() && <button className="btn btn-secondary btn-sm" onClick={promptInstall}>Asenna</button>}
                  </>
                )}
              </div>
            </li>
          )}

          {(support === 'supported' || support === 'needs-install') && (
            <li>
              <span className="moved-num" aria-hidden="true" />
              <div>
                <b>Ilmoitukset kaverikutsuista</b>
                {support === 'needs-install' ? (
                  <p>Avaa BOWL kotinäytöltä ja ota ilmoitukset käyttöön Kaverit-sivun alareunasta. iPhonessa ne toimivat vain kotinäytön sovelluksessa.</p>
                ) : push === 'done' ? (
                  <p><Icon name="check" size={16} className="inline-check" />Ilmoitukset ovat päällä.</p>
                ) : (
                  <>
                    <p>Ilmoitukset pitää ottaa uudessa osoitteessa uudelleen käyttöön.</p>
                    {pushError && <p className="alert alert-warn">{pushError}</p>}
                    <button className="btn btn-secondary btn-sm" onClick={allowPush} disabled={push === 'busy'}>{push === 'busy' ? 'Hetki…' : 'Ota ilmoitukset käyttöön'}</button>
                  </>
                )}
              </div>
            </li>
          )}
        </ol>

        <div className="sheet-actions">
          <button className="btn btn-primary btn-block" onClick={close}>Selvä!</button>
        </div>
      </div>
    </Modal>
  );
}
