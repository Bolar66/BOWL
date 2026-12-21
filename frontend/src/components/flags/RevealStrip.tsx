import { motion } from 'framer-motion';
import { RESULT_ICON } from './resultIcons';
import type { FlagPlayer, FlagReveal, RevealResult } from './types';

// Sparks for a correct answer
const BURST = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * Math.PI * 2;
  return { x: Math.cos(angle) * 46, y: Math.sin(angle) * 26 };
});
function Burst() {
  return (
    <span className="burst" aria-hidden="true">
      {BURST.map((b, i) => (
        <motion.span
          key={i}
          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          animate={{ x: b.x, y: b.y, opacity: 0, scale: 0.4 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        />
      ))}
    </span>
  );
}

// The result row at the reveal: own result, points, streak and the others' results
export default function RevealStrip({ reveal, mine, myUserId, players }: { reveal: FlagReveal; mine?: RevealResult; myUserId?: number; players: FlagPlayer[] }) {
  const verdict = !mine || mine.correctness === 'none' ? 'Aika loppui' : mine.correctness === 'full' ? 'Oikein!' : mine.correctness === 'half' ? 'Melkein!' : 'Väärin';
  const others = reveal.results.filter(r => r.userId !== myUserId);
  const name = (id: number) => players.find(p => p.userId === id)?.username ?? '?';
  return (
    <div className="reveal-strip">
      <div className={`flag-verdict ${mine?.correctness ?? 'none'}`}>
        {mine?.correctness === 'full' && <Burst />}
        <span>{verdict}</span>
        {mine && mine.points > 0 && <motion.b className="points-pop" initial={{ y: 8, opacity: 0, scale: 0.6 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }}>+{mine.points}</motion.b>}
      </div>
      {mine && mine.streak >= 2 && (
        <p className="streak-line">🔥 {mine.streak} putkeen{mine.streakBonus > 0 ? ` · putkibonus +${mine.streakBonus}` : ''}</p>
      )}
      {mine?.label && mine.correctness !== 'full' && reveal.kind === 'write' && <p className="faint flag-your-answer">Vastasit: {mine.label}</p>}
      {others.length > 0 && (
        <ul className="flag-others">
          {others.map(r => (
            <li key={r.userId} className={r.correctness}>
              <span className="flag-result-icon">{RESULT_ICON[r.correctness]}</span>
              <span>{name(r.userId)}</span>
              {r.points > 0 && <b>+{r.points}</b>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
