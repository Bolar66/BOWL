import type { ReactNode } from 'react';
import Avatar, { type AvatarData } from './Avatar';

export interface ResultRow {
  player: AvatarData;
  place: number;
  score: number | string;
  detail?: ReactNode;
  // No longer in the room: a new game would start without this player
  left?: boolean;
}

// The final result of a game, the same list for every game
export default function ResultList({ rows, myUserId }: { rows: ResultRow[]; myUserId: number | undefined }) {
  return (
    <ol className="result-list">
      {rows.map(({ player, place, score, detail, left }) => (
        <li key={player.userId} className={left ? 'left' : ''}>
          <span className={`rank ${place === 1 ? 'first' : ''}`}>{place}</span>
          <Avatar player={player} size={36} />
          <span className="result-name">{player.userId === myUserId ? 'You' : player.username}{left && <small>Left the room</small>}</span>
          {detail && <span className="result-detail">{detail}</span>}
          <b className="result-score">{score}</b>
        </li>
      ))}
    </ol>
  );
}
