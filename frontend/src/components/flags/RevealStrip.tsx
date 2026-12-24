import { motion } from 'framer-motion';
import Icon from '../Icon';
import type { FlagReveal, RevealResult } from './types';

// The own result at the reveal: right or wrong, the points and the streak. How it went for the others is
// shown next to their pictures (FlagPlayerChips).
export default function RevealStrip({ reveal, mine }: { reveal: FlagReveal; mine?: RevealResult }) {
  const result = mine?.correctness ?? 'none';
  const verdict = { full: 'Correct!', half: 'Almost!', wrong: 'Wrong', none: 'Time’s up' }[result];
  let note: string | null = null;
  if (mine && mine.streak >= 2) note = `${mine.streak} right in a row${mine.streakBonus > 0 ? `, bonus +${mine.streakBonus}` : ''}`;
  else if (reveal.neighbours && reveal.neighbours > 2) note = `${reveal.name} has ${reveal.neighbours} neighbours by land.`;
  else if (mine?.label && result !== 'full' && reveal.kind === 'write') note = `You answered: ${mine.label}`;
  return (
    <div className="flag-foot">
      <div className={`flag-verdict ${result}`} role="status">
        <span>{verdict}</span>
        {mine && mine.points > 0 && (
          <motion.b initial={{ y: 10, opacity: 0, scale: 0.6 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.1 }}>+{mine.points}</motion.b>
        )}
      </div>
      <p className="flag-note">{mine && mine.streak >= 2 && <Icon name="flame" size={16} />}{note}</p>
    </div>
  );
}
