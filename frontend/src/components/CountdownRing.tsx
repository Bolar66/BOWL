import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface CountdownRingProps {
  // Kokonaisina sekunteina näytettävä luku (päivittyy Room-sivulta)
  countdown: number;
  // Kierroksen loppuhetki (Date.now()-aikaa) ja kierroksen alkuperäinen pituus — rengas piirretään näistä
  endsAt: number | null;
  totalMs: number;
  // Valmiustilanne: ulkokehällä yksi lohko per pelaaja, joka syttyy valinnan lukittuessa
  picked: number;
  players: number;
}

const SIZE = 120;
const C = SIZE / 2;
const STROKE = 6;
const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const OUTER = 55;
const CHANT: Record<number, string> = { 3: 'Kivi', 2: 'Paperi', 1: 'Sakset!', 0: 'Nyt!' };

// Väri liukuu ajan mukana: vihreä → oranssi → punainen
function ringColor(fraction: number) {
  if (fraction > 0.5) return 'var(--accent-line)';
  if (fraction > 0.25) return 'var(--warn)';
  return 'var(--danger)';
}

// Ulkokehän lohko kaarena (asteina, 0 = ylhäällä)
function arcPath(fromDeg: number, toDeg: number) {
  const point = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${(C + OUTER * Math.cos(rad)).toFixed(2)} ${(C + OUTER * Math.sin(rad)).toFixed(2)}`;
  };
  return `M ${point(fromDeg)} A ${OUTER} ${OUTER} 0 ${toDeg - fromDeg > 180 ? 1 : 0} 1 ${point(toDeg)}`;
}

export default function CountdownRing({ countdown, endsAt, totalMs, picked, players }: CountdownRingProps) {
  const arcRef = useRef<SVGCircleElement>(null);
  const shown = useRef(1);
  const urgent = countdown <= 3;
  const allReady = players > 0 && picked >= players;
  // Viimeiset sekunnit huudetaan kuin oikeassa pelissä: kivi… paperi… sakset!
  const chant = CHANT[countdown];

  // Rengas päivitetään joka ruudunpäivityksellä suoraan DOMiin, joten se tyhjenee sileästi eikä sekunti
  // kerrallaan. Kun aika lyhenee yhtäkkiä (kaikki valitsivat), rengas liukuu pehmeästi uuteen kohtaan.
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
        arc.style.stroke = allReady ? 'var(--accent-line)' : ringColor(shown.current);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [endsAt, totalMs, allReady]);

  const gap = players > 1 ? 14 : 0;
  const span = 360 / Math.max(players, 1);

  return (
    <div className={`countdown ${urgent && !allReady ? 'urgent' : ''} ${allReady ? 'all-ready' : ''}`}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle className="cd-face" cx={C} cy={C} r={RADIUS + 6} />
        <circle className="cd-track" cx={C} cy={C} r={RADIUS} strokeWidth={STROKE} />
        <circle
          ref={arcRef}
          className="cd-arc"
          cx={C} cy={C} r={RADIUS}
          strokeWidth={STROKE}
          strokeDasharray={CIRCUMFERENCE}
          transform={`rotate(-90 ${C} ${C})`}
        />
        {players > 1 && Array.from({ length: players }, (_, i) => (
          <path
            key={i}
            className={`cd-seg ${i < picked ? 'on' : ''}`}
            d={arcPath(i * span + gap / 2, (i + 1) * span - gap / 2)}
          />
        ))}
        {allReady && <circle key="burst" className="cd-burst" cx={C} cy={C} r={RADIUS} />}
      </svg>
      <span className="sr-only" aria-live="polite">{picked}/{players} valinnut</span>
      <AnimatePresence initial={false}>
        <motion.span
          key={countdown}
          className={`countdown-num ${chant ? 'chant' : ''}`}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.2, 0.8, 0.2, 1] } }}
          exit={{ opacity: 0, y: -12, transition: { duration: 0.2 } }}
        >
          {chant ?? countdown}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
