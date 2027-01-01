import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useServerUpdate } from '../hooks/serverUpdate';
import MendedBowl from './MendedBowl';

// In the menus: a new version is taking over, and the page opens by itself when it is ready. A game tells it in its own way
// (ConnectionNotice.tsx). On the other pages the player may be writing something, or playing a game that needs no server, so
// nothing is put over them.
const MENUS = new Set(['/games', '/rps', '/flag-quiz', '/trivia', '/shuffleboard', '/cards', '/last-card', '/fifty-two', '/holdem', '/friends']);
// Usually it is over so soon that nobody needs to know
const SHOW_AFTER_MS = 800;
// But a view that only flashes would be worse than none
const STAY_MS = 2_000;

export default function ServerUpdate() {
  const updating = useServerUpdate();
  const { pathname } = useLocation();
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);
  useEffect(() => {
    const wait = updating ? SHOW_AFTER_MS : Math.max(0, shownAt.current + STAY_MS - Date.now());
    const timer = setTimeout(() => {
      if (updating) shownAt.current = Date.now();
      setShown(updating);
    }, wait);
    return () => clearTimeout(timer);
  }, [updating]);

  if (!shown || !MENUS.has(pathname)) return null;
  return (
    <div className="server-wake server-update" role="status">
      <MendedBowl />
      <h2>BOWL is being updated</h2>
      <p className="muted">A new version is on its way in. This page opens by itself when it is ready.</p>
    </div>
  );
}
