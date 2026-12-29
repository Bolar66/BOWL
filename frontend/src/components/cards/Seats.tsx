import ChatBubble, { type BubbleData } from '../ChatBubble';
import { playerIn, type CardRoomInfo, type Note } from './types';

// The names of the others above their heads, with what each game tells of them
export default function Seats({ room, others, acting, wonBy = [], bubbles, scored, tell, noteFor, stays, dealer }: {
  room: CardRoomInfo;
  others: readonly number[];
  // Whose turn it is, and who has just won something
  acting: number | null;
  wonBy?: readonly number[];
  bubbles: Record<number, BubbleData>;
  // Are there points to show?
  scored: boolean;
  // The line under the name, the latest thing that is said, and what is said as long as it is true
  tell: (id: number) => string;
  noteFor: (id: number) => Note | null;
  // Who deals, in a game where it matters
  dealer?: number;
  stays?: (id: number) => { text: string; look: string } | null;
}) {
  return others.map((id, k) => {
    // What is said on the edges grows towards the middle of the screen
    const edgeOf = others.length < 2 ? '' : k === 0 ? 'first' : k === others.length - 1 ? 'last' : '';
    const player = playerIn(room, id);
    const note = noteFor(id);
    const lasting = stays?.(id);
    return (
      <div key={id} className={`lc-seat ${edgeOf} ${acting === id ? 'acting' : ''} ${player.connected ? '' : 'away'} ${wonBy.includes(id) ? 'won' : ''}`} data-at={`seat${id}`} data-seat>
        <b>{player.username}{dealer === id && <small aria-label=", the dealer">D</small>}</b>
        <span>{player.connected ? tell(id) : 'Away'}{scored && <i data-one={room.game!.scores[id] === 1 || undefined}>{room.game!.scores[id] ?? 0}</i>}</span>
        {note ? <em key={note.n} className={`lc-note ${note.loud ? 'loud' : ''}`}>{note.text}</em> : lasting && <em key={lasting.text} className={`lc-note ${lasting.look}`}>{lasting.text}</em>}
        <ChatBubble bubble={bubbles[id] ?? null} side={edgeOf === 'first' ? 'up-start' : edgeOf === 'last' ? 'up-end' : 'up'} />
      </div>
    );
  });
}
