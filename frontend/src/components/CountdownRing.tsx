import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface CountdownRingProps {
  // The number shown, in whole seconds (updated by the Room page)
  countdown: number;
  // The end of the round (in Date.now() time) and its original length; the ring is drawn from these
  endsAt: number | null;
  totalMs: number;
  // One segment per player on the outer ring; it takes the player's colour when the pick is locked
  players: { id: number; color: string; picked: boolean }[];
}

const SIZE = 120;
const C = SIZE / 2;
const STROKE = 9;
const RADIUS = 41;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const OUTER = 55;
const CHANT: Record<number, string> = { 3: 'Rock', 2: 'Paper', 1: 'Scissors!', 0: 'Shoot!' };

// The colour changes with time: the colour of the bowl → orange → red
function ringColor(fraction: number) {
  if (fraction > 0.5) return 'var(--rim)';
  if (fraction > 0.25) return 'var(--warn)';
  return 'var(--danger)';
}

// A segment of the outer ring as an arc (in degrees, 0 = top)
function arcPath(fromDeg: number, toDeg: number) {
  const point = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${(C + OUTER * Math.cos(rad)).toFixed(2)} ${(C + OUTER * Math.sin(rad)).toFixed(2)}`;
  };
  return `M ${point(fromDeg)} A ${OUTER} ${OUTER} 0 ${toDeg - fromDeg > 180 ? 1 : 0} 1 ${point(toDeg)}`;
}

export default function CountdownRing({ countdown, endsAt, totalMs, players }: CountdownRingProps) {
  const arcRef = useRef<SVGCircleElement>(null);
  const shown = useRef(1);
  // The last seconds are called out as in the real game: rock… paper… scissors!
  const chant = CHANT[countdown];
  const picked = players.filter(p => p.picked).length;

  // The ring is updated directly in the DOM on every frame, so it empties smoothly and not one second at a
  // time. When the time suddenly gets shorter (everyone has picked), the ring glides to its new position.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = now - last;
      last = now;
      const target = endsAt === null ? shown.current : Math.max(0, Math.min(1, (endsAt - Date.now()) / totalMs));
      shown.current += (target - shown.current) * (1 - Math.exp(-dt / 90));
      const arc = arcRef.current;
      if (arc) {
        arc.setAttribute('stroke-dashoffset', String(CIRCUMFERENCE * (1 - shown.current)));
        arc.style.stroke = ringColor(shown.current);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [endsAt, totalMs]);

  const gap = players.length > 1 ? 16 : 0;
  const span = 360 / Math.max(players.length, 1);

  // mode="wait": the word leaves the bowl before the numbers of the next round come in its place
  return (
    <>
      <span className="sr-only" aria-live="polite">{picked}/{players.length} have picked</span>
      <AnimatePresence mode="wait" initial={false}>
        {chant ? (
          <motion.span
            key={chant}
            className={`table-word ${countdown <= 1 ? 'last' : ''}`}
            initial={{ opacity: 0, scale: 1.35 }}
            animate={{ opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 520, damping: 26 } }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.09 } }}
          >
            {chant}
          </motion.span>
        ) : (
          <motion.div
            key="ring"
            className="countdown"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.2 } }}
            exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.09 } }}
          >
            <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
              <circle className="cd-face" cx={C} cy={C} r={RADIUS} />
              <circle className="cd-track" cx={C} cy={C} r={RADIUS} strokeWidth={STROKE} />
              <circle
                ref={arcRef}
                className="cd-arc"
                cx={C} cy={C} r={RADIUS}
                strokeWidth={STROKE}
                strokeDasharray={CIRCUMFERENCE}
                transform={`rotate(-90 ${C} ${C})`}
              />
              {players.length > 1 && players.map((p, i) => (
                <path
                  key={p.id}
                  className="cd-seg"
                  style={p.picked ? { stroke: p.color } : undefined}
                  d={arcPath(i * span + gap / 2, (i + 1) * span - gap / 2)}
                />
              ))}
            </svg>
            <span className="countdown-num">{countdown}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
