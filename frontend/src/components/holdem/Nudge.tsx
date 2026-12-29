import { useEffect, useRef } from 'react';

const SHOWN_MS = 8_000;
const READ_MS = 2_500;

// Tells once that the bowl gives hints. It goes away by itself, because on a phone it covers a part of the table.
export default function Nudge({ onOpen, onSeen }: { onOpen: () => void; onSeen: () => void }) {
  const seen = useRef(onSeen);
  useEffect(() => { seen.current = onSeen; });
  useEffect(() => {
    const since = Date.now();
    const timer = setTimeout(() => seen.current(), SHOWN_MS);
    // The turn ended before that, but there was time to read it
    return () => { clearTimeout(timer); if (Date.now() - since > READ_MS) seen.current(); };
  }, []);
  return <button className="he-nudge" onClick={onOpen}>Need a hint? Tap me.</button>;
}
