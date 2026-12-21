import { motion } from 'framer-motion';
import type { Proclamation } from '../constants/proclamation';

// The announcement of the round in the middle of the table: the winner's name is "slammed" on the table, and
// a line and the rule ("Kivi murskaa sakset") are drawn below it. Starts only when the cards have turned.
const DELAY = 0.65;

export default function RoundProclamation({ eyebrow, names, sub, tone, offsetY = 0 }: Proclamation & { offsetY?: number }) {
  const long = names.join(', ').length > 14;
  return (
    <motion.div
      className={`proclamation ${tone} ${long ? 'long' : ''}`}
      role="status"
      style={{ y: offsetY }}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.25 } }}
    >
      <motion.span
        className="proclamation-glow"
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.4 }}
        animate={{ opacity: [0, 0.9, 0.35], scale: [0.4, 1.1, 1] }}
        transition={{ duration: 0.9, delay: DELAY, times: [0, 0.3, 1], ease: 'easeOut' }}
      />
      {eyebrow && (
        <motion.span
          className="proclamation-eyebrow"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: DELAY }}
        >
          {eyebrow}
        </motion.span>
      )}
      <motion.span
        className="proclamation-title"
        initial={{ opacity: 0, scale: 1.5, filter: 'blur(8px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        transition={{ type: 'spring', stiffness: 320, damping: 22, delay: DELAY }}
      >
        {names.map((name, i) => (
          <span key={i}>
            {i > 0 && (i === names.length - 1 ? ' & ' : ', ')}
            <span className="nowrap">{name}</span>
          </span>
        ))}
      </motion.span>
      <motion.span
        className="proclamation-line"
        aria-hidden="true"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.45, delay: DELAY + 0.25, ease: [0.2, 0.8, 0.2, 1] }}
      />
      {sub && (
        <motion.span
          className="proclamation-sub"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: DELAY + 0.4 }}
        >
          {sub}
        </motion.span>
      )}
    </motion.div>
  );
}
