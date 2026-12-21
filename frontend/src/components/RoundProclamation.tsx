import { motion } from 'framer-motion';
import type { Proclamation } from '../constants/proclamation';

// The announcement of the round in the place of the pick buttons: who won and with which rule ("Kivi murskaa
// sakset"). Comes when the cards have turned and the winning hand rises to the middle of the table.
const DELAY = 0.7;

export default function RoundProclamation({ eyebrow, names, sub, tone }: Proclamation) {
  const long = names.join(', ').length > 14;
  return (
    <motion.div
      className={`proclamation ${tone} ${long ? 'long' : ''}`}
      role="status"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 26, delay: DELAY }}
    >
      {eyebrow && <span className="proclamation-eyebrow">{eyebrow}</span>}
      <span className="proclamation-title">
        {names.map((name, i) => (
          <span key={i}>
            {i > 0 && (i === names.length - 1 ? ' & ' : ', ')}
            <span className="nowrap">{name}</span>
          </span>
        ))}
      </span>
      {sub && <span className="proclamation-sub">{sub}</span>}
    </motion.div>
  );
}
