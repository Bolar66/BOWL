import { useEffect, useRef, useState } from 'react';
import { studioFx } from '../../studio/sound';

const TOO_EARLY = -1;

// The button of the opening contest. The time is measured here from the moment when it turns green, so that a slow
// connection does not lose the contest.
export default function Buzzer({ green, answer, onPress }: { green: boolean; answer: number | null; onPress: (ms: number) => void }) {
  const greenAt = useRef<number | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [pressed, setPressed] = useState<number | null>(answer);
  useEffect(() => { if (green) greenAt.current ??= performance.now(); }, [green]);
  // The space bar works as a button at once
  useEffect(() => { button.current?.focus({ preventScroll: true }); }, []);

  const press = () => {
    if (pressed !== null) return;
    const ms = greenAt.current === null ? TOO_EARLY : Math.max(1, Math.round(performance.now() - greenAt.current));
    setPressed(ms);
    if (ms === TOO_EARLY) studioFx.wrong();
    onPress(ms);
  };
  const early = pressed === TOO_EARLY;
  const text = early ? 'Too early!' : pressed !== null ? `${pressed} ms` : green ? 'Hit it!' : 'Wait…';
  return (
    <button ref={button} className={`tv-buzz ${early ? 'early' : green ? 'now' : ''} ${pressed !== null ? 'hit' : ''}`} onPointerDown={press} onClick={press}>{text}</button>
  );
}
