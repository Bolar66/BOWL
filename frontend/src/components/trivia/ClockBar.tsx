import { useEffect, useRef } from 'react';
import type { Clock } from './types';

const LOW = 0.3;

// The time that is left. It is moved with the clock of the device and not with an animation, so that it also works when
// the device asks for less movement.
export default function ClockBar({ clock, paused }: { clock: Clock; paused: boolean }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (paused) return;
    const move = () => {
      const left = Math.min(1, Math.max(0, (clock.endsAt - performance.now()) / clock.timeMs));
      const el = bar.current;
      if (!el) return;
      el.style.setProperty('--left', String(left));
      el.classList.toggle('low', left < LOW);
    };
    move();
    const timer = setInterval(move, 60);
    return () => clearInterval(timer);
  }, [clock, paused]);
  return <div className="tv-clock" ref={bar} aria-hidden="true"><i /></div>;
}
