import Avatar from '../Avatar';
import type { TriviaPlayer, Shown } from './types';

// The players and their points above the answer panel. A lime frame tells who has answered.
export default function Strip({ players, shown, answered, myId }: { players: TriviaPlayer[]; shown: Shown; answered: readonly number[]; myId: number }) {
  const sorted = [...players].sort((a, b) => (shown[b.userId]?.score ?? 0) - (shown[a.userId]?.score ?? 0));
  return (
    <ol className="tv-strip" aria-label="Standings">
      {sorted.map(p => {
        const { score = 0, boost = 0 } = shown[p.userId] ?? {};
        const mine = p.userId === myId;
        return (
          <li key={p.userId} className={`${mine ? 'me' : ''} ${answered.includes(p.userId) ? 'locked' : ''} ${p.connected ? '' : 'away'}`}>
            <Avatar player={p} size={24} />
            <b>{score}</b>
            <span className="sr-only">{mine ? 'You' : p.username}{answered.includes(p.userId) ? ', answered' : ''}{p.connected ? '' : ', away'}</span>
            {boost > 0 && <em title="Boost">+{boost}</em>}
          </li>
        );
      })}
    </ol>
  );
}
