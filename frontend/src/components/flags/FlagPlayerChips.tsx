import Avatar from '../Avatar';
import ChatBubble, { type BubbleData } from '../ChatBubble';
import type { FlagPlayer } from './types';

// The player row: profile pictures, points and marks for those who have answered
export default function FlagPlayerChips({ players, myUserId, bubbles, showScore, showAnswered }: {
  players: FlagPlayer[]; myUserId?: number; bubbles: Record<number, BubbleData>; showScore: boolean; showAnswered: boolean;
}) {
  const sorted = showScore ? [...players].sort((a, b) => b.score - a.score) : players;
  return (
    <ul className="flag-players">
      {sorted.map(p => (
        <li key={p.userId} className={`${p.connected ? '' : 'away'} ${p.userId === myUserId ? 'me' : ''}`}>
          <span className="flag-player-avatar">
            <Avatar player={{ userId: p.userId, username: p.username, avatarEmoji: p.avatarEmoji, avatarColor: p.avatarColor, avatarImage: p.avatarImage }} size={36} />
            {showAnswered && p.answered && <span className="answered-mark" aria-label="vastasi">✓</span>}
            <ChatBubble bubble={bubbles[p.userId] ?? null} side="up" />
          </span>
          <span className="flag-player-name">{p.userId === myUserId ? 'Sinä' : p.username}</span>
          {showScore && <b className="flag-player-score">{p.score}</b>}
        </li>
      ))}
    </ul>
  );
}
