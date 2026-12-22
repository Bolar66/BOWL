import { motion } from 'framer-motion';
import Avatar from '../Avatar';
import ChatBubble, { type BubbleData } from '../ChatBubble';
import Icon from '../Icon';
import ResultIcon from './ResultIcon';
import type { FlagPlayer, RevealResult } from './types';

// The players during a game, the best first: points, who has answered, and at the reveal how it went
export default function FlagPlayerChips({ players, myUserId, bubbles, results }: {
  players: FlagPlayer[]; myUserId?: number; bubbles: Record<number, BubbleData>; results: RevealResult[] | null;
}) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return (
    <ul className="flag-players" aria-label="Pistetilanne">
      {sorted.map(p => {
        const result = results?.find(r => r.userId === p.userId);
        return (
          <motion.li key={p.userId} layout transition={{ type: 'spring', stiffness: 380, damping: 32 }} className={p.connected ? '' : 'away'}>
            <span className="flag-player-avatar">
              <Avatar player={p} size={40} />
              {result
                ? <ResultIcon result={result.correctness} />
                : p.answered && <span className="answered-mark" role="img" aria-label="vastasi"><Icon name="check" size={13} /></span>}
              <ChatBubble bubble={bubbles[p.userId] ?? null} side="up" />
            </span>
            <span className="flag-player-text">
              <span className="flag-player-name">{p.userId === myUserId ? 'Sinä' : p.username}</span>
              <span className="flag-player-score">
                <b>{p.score}</b>
                {result && result.points > 0 && <span className="flag-player-gain">+{result.points}</span>}
              </span>
            </span>
          </motion.li>
        );
      })}
    </ul>
  );
}
