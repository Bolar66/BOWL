import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// Rengas piirtyy tasaisesti koko laskennan ajan ja numerot putoavat paikalleen terävöityen.
// Rengas päivitetään JavaScriptillä, jotta se toimii myös "vähennä liikettä" -asetuksella.
const COUNTDOWN_R = 80;
const COUNTDOWN_LEN = 2 * Math.PI * COUNTDOWN_R;

export default function FlagCountdown({ startingAt, caption }: { startingAt: number; caption: string }) {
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
          <circle className="countdown-track" cx="100" cy="100" r={COUNTDOWN_R} />
          <circle ref={ring} className="countdown-ring" cx="100" cy="100" r={COUNTDOWN_R} strokeDasharray={COUNTDOWN_LEN} strokeDashoffset={COUNTDOWN_LEN} transform="rotate(-90 100 100)" />
        </svg>
        {/* Poistuva ja tuleva numero päällekkäin CSS-gridillä. popLayout-tila tekisi saman lisäämällä
            sivulle <style>-elementin, jonka sisältöturvakäytäntö (CSP) estää. */}
        <div className="flag-countdown-num" role="timer" aria-live="assertive">
          <AnimatePresence>
            <motion.span
              key={label}
              className={label === 'Nyt!' ? 'go' : ''}
              initial={{ y: -36, scale: 1.4, opacity: 0, filter: 'blur(6px)' }}
              animate={{ y: 0, scale: 1, opacity: 1, filter: 'blur(0px)' }}
              exit={{ y: 26, scale: 0.7, opacity: 0, filter: 'blur(4px)' }}
              transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            >
              {label}
            </motion.span>
          </AnimatePresence>
        </div>
      </div>
      <p className="muted">{caption}</p>
    </div>
  );
}
