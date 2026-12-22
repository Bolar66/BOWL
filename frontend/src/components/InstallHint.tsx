import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { canPromptInstall, isIos, isStandalone, onInstallChange, promptInstall } from '../constants/install';
import Icon from './Icon';

const DISMISS_KEY = 'kpsl-install-dismissed';

// Safari's Share icon (a square and an arrow pointing up), so that the right button is easy to recognise
function ShareIcon() {
  return (
    <svg className="share-glyph" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function wasDismissed() {
  try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
}

// A hint to add the game to the home screen. Shown only when playing in a browser on a phone, and it can be
// closed for good.
export default function InstallHint() {
  const [, rerender] = useState(0);
  const [dismissed, setDismissed] = useState(wasDismissed);
  useEffect(() => onInstallChange(() => rerender(n => n + 1)), []);

  const ios = isIos();
  const show = !dismissed && !isStandalone() && (ios || canPromptInstall());

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* private browsing */ }
  }

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="install-hint"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0, marginTop: -14 }}
          transition={{ duration: 0.3 }}
        >
          <img src="/icon-192.png" alt="" className="install-icon" />
          <div className="install-text">
            <b>Lisää peli kotinäytölle</b>
            {ios ? (
              <span>Napauta Safarin <ShareIcon /> Jaa-nappia ja valitse ”Lisää Koti-valikkoon”.</span>
            ) : (
              <span>Avautuu kuin sovellus.</span>
            )}
          </div>
          {!ios && <button className="btn btn-primary install-btn" onClick={promptInstall}>Asenna</button>}
          <button className="install-close" onClick={dismiss} aria-label="Sulje vihje"><Icon name="cross" size={18} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
