import type { CSSProperties } from 'react';
import { motion } from 'framer-motion';
import type { Credit } from '../../../../shared/daily';
import '../BowlArt.css';
import './DailyBowl.css';

// The bowl of the day: the date is painted on it, and every answer drops a ball into it

const PLACES = [{ x: -30, y: 10 }, { x: 0, y: 12 }, { x: 30, y: 10 }, { x: -15, y: 34 }, { x: 15, y: 34 }];
const LOOK = ['wrong', 'partly', 'right'] as const;

export function Ball({ credit }: { credit: Credit | null }) {
  return (
    <svg className={`daily-ball ${credit === null ? 'empty' : LOOK[credit]}`} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" />
      {credit === 2 && <path d="M12 21l6 6 11-13" />}
      {credit === 1 && <path d="M12 20h16" />}
      {credit === 0 && <path d="M14 14l12 12M26 14L14 26" />}
    </svg>
  );
}

// still = the balls are in the bowl already and do not fall into it
export default function DailyBowl({ date, credits, still = false }: { date: string; credits: readonly Credit[]; still?: boolean }) {
  return (
    <span className="bowl-art daily-bowl" aria-hidden="true">
      {PLACES.map((place, i) => {
        const credit = credits[i];
        return (
          <span key={i} className="bowl-piece" style={{ '--x': place.x, '--y': place.y, '--r': 0 } as CSSProperties}>
            <span className="bowl-piece-body">
              {credit === undefined ? <Ball credit={null} /> : (
                <motion.span className="daily-drop" initial={still ? false : { y: -220 }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 240, damping: 15 }}><Ball credit={credit} /></motion.span>
              )}
            </span>
          </span>
        );
      })}
      <svg className="bowl-front" viewBox="0 0 200 108">
        <rect x="66" y="92" width="68" height="16" rx="8" />
        <path d="M6 0h188a6 6 0 0 1 6 6.5C196 60 154 96 100 96S4 60 0 6.5A6 6 0 0 1 6 0Z" />
        <text x="100" y="66" textAnchor="middle">{date}</text>
      </svg>
    </span>
  );
}
