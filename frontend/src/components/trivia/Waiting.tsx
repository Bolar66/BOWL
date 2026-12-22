import type { Ref } from 'react';
import Avatar from '../Avatar';
import { listNames } from '../../constants/trivia';
import ClockBar from './ClockBar';
import type { Clock, TriviaPlayer } from './types';

const MOST_NAMES = 2;

// The game is waiting for the others: who they are, and how long they still have
export default function Waiting({ players, choosing, clock, paused, ref }: { players: TriviaPlayer[]; choosing: boolean; clock: Clock; paused: boolean; ref: Ref<HTMLDivElement> }) {
  const names = players.length > MOST_NAMES ? `${players.length} players` : listNames(players.map(p => p.username));
  return (
    <div className="tv-waiting" ref={ref} role="status">
      <span className="tv-waiting-faces">{players.slice(0, 5).map(p => <Avatar key={p.userId} player={p} size={28} />)}</span>
      <span>{choosing ? `${names} is choosing a topic` : `Waiting for ${names}`}</span>
      <ClockBar clock={clock} paused={paused} />
    </div>
  );
}
