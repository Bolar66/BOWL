import type { ReactNode } from 'react';
import Avatar, { type AvatarData } from './Avatar';

export interface ResultRow {
  player: AvatarData;
  place: number;
  score: number;
  detail?: ReactNode;
}

// The final result of a game, the same list for every game
export default function ResultList({ rows, myUserId }: { rows: ResultRow[]; myUserId: number | undefined }) {
  return (
    <ol className="result-list">
      {rows.map(({ player, place, score, detail }) => (
        <li key={player.userId}>
          <span className={`rank ${place === 1 ? 'first' : ''}`}>{place}</span>
          <Avatar player={player} size={36} />
          <span className="result-name">{player.userId === myUserId ? 'Sinä' : player.username}</span>
          {detail && <span className="result-detail">{detail}</span>}
          <b className="result-score">{score}</b>
        </li>
      ))}
    </ol>
  );
}
