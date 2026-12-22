import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// The bowl from above: its rim is drawn evenly over the whole countdown, and the numbers drop into it. The rim
// is updated with JavaScript, so that it also works with the "reduce motion" setting.
const COUNTDOWN_R = 90;
const COUNTDOWN_LEN = 2 * Math.PI * COUNTDOWN_R;

export default function FlagCountdown({ startingAt, caption }: { startingAt: number; caption: ReactNode }) {
  const [total] = useState(() => Math.max(1, startingAt - Date.now()));
  const ring = useRef<SVGCircleElement>(null);
  const [label, setLabel] = useState(() => String(Math.max(1, Math.ceil((startingAt - Date.now()) / 1000))));
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const remaining = startingAt - Date.now();
      const p = Math.min(1, Math.max(0, 1 - remaining / total));
      const eased = 1 - (1 - p) * (1 - p);
      ring.current?.setAttribute('stroke-dashoffset', (COUNTDOWN_LEN * (1 - eased)).toFixed(1));
      setLabel(remaining > 0 ? String(Math.ceil(remaining / 1000)) : 'Nyt!');
      if (remaining > -1000) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [startingAt, total]);
  return (
    <div className="flag-countdown">
      <div className="countdown-dial">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle className="countdown-basin" cx="100" cy="100" r={COUNTDOWN_R} />
          <circle className="countdown-track" cx="100" cy="100" r={COUNTDOWN_R} />
          <circle ref={ring} className="countdown-ring" cx="100" cy="100" r={COUNTDOWN_R} strokeDasharray={COUNTDOWN_LEN} strokeDashoffset={COUNTDOWN_LEN} transform="rotate(-90 100 100)" />
        </svg>
        {/* The leaving and the arriving number are stacked with CSS grid. The popLayout mode would do the
            same by adding a <style> element to the page, which the Content Security Policy (CSP) blocks. */}
        <div className="flag-countdown-num" role="timer" aria-live="assertive">
          <AnimatePresence>
            <motion.span
              key={label}
              className={label === 'Nyt!' ? 'go' : ''}
              initial={{ y: -70, scale: 1.3, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0, transition: { duration: 0.12 } }}
              transition={{ type: 'spring', stiffness: 380, damping: 24 }}
            >
              {label}
            </motion.span>
          </AnimatePresence>
        </div>
      </div>
      <p className="countdown-caption">{caption}</p>
    </div>
  );
}
