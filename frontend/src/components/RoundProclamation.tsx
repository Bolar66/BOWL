import { motion } from 'framer-motion';
import type { Proclamation } from '../constants/proclamation';

// The announcement of the round in the place of the pick buttons: who won and with which rule ("Kivi murskaa
// sakset"). Shown at the moment the winning hand hits the table.
export default function RoundProclamation({ eyebrow, names, sub, tone }: Proclamation) {
  const long = names.join(', ').length > 14;
  return (
    <motion.div
      className={`proclamation ${tone} ${long ? 'long' : ''}`}
      role="status"
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 480, damping: 30 }}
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
