import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { API_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { loadMenu, prepareOffline } from '../offline/ready';
import WakeReaction from './WakeReaction';

const SHOW_AFTER_MS = 1500;
const REQUEST_TIMEOUT_MS = 8000;
const RETRY_MS = 2000;
// The server has been awake long before this. The device may say that it is online, although nothing gets through.
const LOST_AFTER_S = 75;
// The server falls asleep after a quarter of an hour. An app that was out of sight almost that long asks again.
const AWAY_MS = 10 * 60_000;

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
// played while waiting. Without a connection there are whole games that run in the browser (offline/ready.ts). If the user has played, the view does not close in the middle of it but tells that
// the server is awake and waits for the "Continue" button.
type OfflineMenu = ComponentType<{ onPlay: (path: string) => void; onFound: (count: number) => void }>;

export default function ServerWake() {
  const { token } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [Menu, setMenu] = useState<OfflineMenu | null>(null);
  const [found, setFound] = useState(0);
  // The game that was chosen here. The view comes back when the player leaves it, if there still is no connection.
  const [chosen, setChosen] = useState<string | null>(null);
  const [waking, setWaking] = useState(false);
  const [awake, setAwake] = useState(false);
  const [seconds, setSeconds] = useState(0);
  // The server has answered
  const [answered, setAnswered] = useState(false);
  const played = useRef(false);
  // The app opens from the cache also without a connection. Then there is no point in waiting for the server.
  const online = useSyncExternalStore(onConnectionChange, () => navigator.onLine);
  const lost = waking && !awake && (!online || seconds >= LOST_AFTER_S);
  const signedIn = !!token;
  // How many times the app has come back after a long time
  const [returns, setReturns] = useState(0);
  useEffect(() => {
    let hiddenAt: number | null = null;
    const change = () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (hiddenAt === null || Date.now() - hiddenAt < AWAY_MS) return;
      played.current = false;
      setAwake(false);
      setAnswered(false);
      setSeconds(0);
      setReturns(n => n + 1);
    };
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);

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
      setAnswered(true);
      if (played.current) setAwake(true);
      else setWaking(false);
    }
    check();

    return () => {
      cancelled = true;
      clearTimeout(showTimer);
      clearInterval(ticker);
    };
  }, [returns]);

  // A game belongs to a player, so a new one has to sign in first
  useEffect(() => {
    if (!lost || !signedIn) return;
    loadMenu().then(m => setMenu(() => m.default), () => { /* not kept on this device yet */ });
  }, [lost, signedIn]);
  // When all is well, the device gets ready for the next time
  useEffect(() => (signedIn && answered ? prepareOffline() : undefined), [signedIn, answered]);

  return (
    <AnimatePresence>
      {waking && pathname !== chosen && (
        <motion.div
          className="server-wake"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          // Goes away quickly, so that it does not take the taps meant for the page behind it
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
        >
          <div role="status" aria-live="polite" className="wake-status">
            {awake ? (
              <>
                <h2>The server is awake!</h2>
                <button type="button" className="btn btn-primary" onClick={() => setWaking(false)}>Continue</button>
              </>
            ) : lost ? (
              <>
                <h2>{online ? 'BOWL can’t be reached' : 'No internet connection'}</h2>
                <p className="muted">{found ? 'You can still play these. ' : ''}The rest of BOWL opens by itself when the connection is back.</p>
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
          {lost && Menu && <Menu onPlay={path => { setChosen(path); navigate(path); }} onFound={setFound} />}
          {!(lost && found) && <WakeReaction onPlay={() => { played.current = true; }} />}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
