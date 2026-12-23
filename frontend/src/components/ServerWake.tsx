import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { API_URL } from '../config';
import WakeReaction from './WakeReaction';

const SHOW_AFTER_MS = 1500;
const REQUEST_TIMEOUT_MS = 8000;
const RETRY_MS = 2000;

function onConnectionChange(changed: () => void) {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
}

// The free server falls asleep when nobody is playing, and waking up takes up to a minute. The page then
// comes from the cache (service worker), and this view tells what is being waited for. A reaction test can be
// played while waiting. If the user has played, the view does not close in the middle of it but tells that
// the server is awake and waits for the "Continue" button.
export default function ServerWake() {
  const [waking, setWaking] = useState(false);
  const [awake, setAwake] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const played = useRef(false);
  // The app opens from the cache also without a connection. Then there is no point in waiting for the server.
  const online = useSyncExternalStore(onConnectionChange, () => navigator.onLine);

  useEffect(() => {
    let cancelled = false;
    let ready = false;
    const showTimer = setTimeout(() => { if (!ready) setWaking(true); }, SHOW_AFTER_MS);
    const startedAt = Date.now();
    const ticker = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);

    async function check() {
      while (!cancelled) {
        const controller = new AbortController();
        const abort = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
          const res = await fetch(`${API_URL}/health`, { signal: controller.signal, cache: 'no-store' });
          if (res.ok) break;
        } catch { /* the server does not answer yet */ }
        finally { clearTimeout(abort); }
        await new Promise(r => setTimeout(r, RETRY_MS));
      }
      ready = true;
      clearInterval(ticker);
      if (cancelled) return;
      if (played.current) setAwake(true);
      else setWaking(false);
    }
    check();

    return () => {
      cancelled = true;
      clearTimeout(showTimer);
      clearInterval(ticker);
    };
  }, []);

  return (
    <AnimatePresence>
      {waking && (
        <motion.div
          className="server-wake"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div role="status" aria-live="polite" className="wake-status">
            {awake ? (
              <>
                <h2>The server is awake!</h2>
                <button type="button" className="btn btn-primary" onClick={() => setWaking(false)}>Continue</button>
              </>
            ) : !online ? (
              <>
                <h2>No internet connection</h2>
                <p className="muted">BOWL goes on by itself when your device is online again.</p>
              </>
            ) : (
              <>
                <h2>Waking up the server…</h2>
                <p className="muted">
                  The server falls asleep when nobody has played for a while. Waking up usually takes less than a minute.
                </p>
                <p className="faint wake-seconds">{seconds} s</p>
              </>
            )}
          </div>
          <WakeReaction onPlay={() => { played.current = true; }} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
