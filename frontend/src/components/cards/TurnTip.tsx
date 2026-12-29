import { useEffect, useState } from 'react';
import Icon from '../Icon';

// Until the app is closed: the tip is not shown again for every game
let refused = false;
const SHOWN_MS = 14_000;

// On a phone on its side the table and the cards are bigger
export default function TurnTip({ tall }: { tall: boolean }) {
  const [closed, setClosed] = useState(refused);
  const phone = window.matchMedia('(pointer: coarse) and (max-width: 600px)').matches;
  const open = !closed && tall && phone;
  const close = () => { refused = true; setClosed(true); };
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(close, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [open]);
  if (!open) return null;
  return (
    <aside className="lc-tip" aria-label="A tip">
      <svg viewBox="0 0 64 64" aria-hidden="true"><g><rect x="19" y="7" width="26" height="50" rx="6" /><path d="M29 50.5h6" /></g></svg>
      <p><b>Turn your phone sideways</b>The table is bigger that way. Rotation lock must be off.</p>
      <button onClick={close} aria-label="Not now"><Icon name="cross" size={20} /></button>
    </aside>
  );
}
