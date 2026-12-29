import { betInName, seatAngles } from '../../cards/places';
import { shownPots } from '../../cards/pots';
import ChatBubble, { type BubbleData } from '../ChatBubble';
import { playerIn, type Note } from '../cards/types';
import Puck from './Puck';
import type { HoldemRoomInfo } from './types';
import { chips, markersOf, stateOf } from './words';

// The texts around the table: the names with what each player did last or how many chips they have, the bets and the pots.
// The name of somebody who is not in the picture waits at the edge, and a press on it looks at them.
export default function HoldemSeats({ room, others, tall, myId, bubbles, noteFor, onLook }: {
  room: HoldemRoomInfo; others: readonly number[]; tall: boolean; myId: number; bubbles: Record<number, BubbleData>; noteFor: (id: number) => Note | null; onLook: (id: number) => void;
}) {
  const game = room.game!;
  const done = room.phase === 'end' || room.phase === 'over';
  const pots = shownPots(game);
  const angles = seatAngles(others.length, tall, true);
  const inName = (id: number) => betInName(angles[others.indexOf(id)] ?? 0, tall);
  const bet = (id: number) => <><span className="sr-only">{id === myId ? 'Your bet' : `The bet of ${playerIn(room, id).username}`} </span>{chips(game.bets[id]!)}</>;
  return (
    <>
      {others.map((id, k) => {
        const edgeOf = others.length < 2 ? '' : k === 0 ? 'first' : k === others.length - 1 ? 'last' : '';
        const player = playerIn(room, id);
        const { text, said } = stateOf(room, id);
        const note = noteFor(id);
        const out = !game.in.includes(id);
        const won = done && game.wins.some(win => win.by === id);
        return (
          <button
            key={id} type="button" tabIndex={-1} data-at={`seat${id}`} data-seat onClick={() => onLook(id)}
            className={`he-tag ${edgeOf} ${game.turn === id ? 'acting' : ''} ${said ? 'says' : ''} ${out ? 'out' : ''} ${won ? 'won' : ''} ${player.connected ? '' : 'away'}`}
          >
            {markersOf(game, id).map(role => <Puck key={role} role={role} />)}
            <b>{player.username}</b><i>{player.connected || out ? text : `Away, ${text}`}</i>
            {inName(id) && !!game.bets[id] && <span className="he-bet">{bet(id)}</span>}
            {note && <em key={note.n} className={`lc-note ${note.loud ? 'loud' : ''}`}>{note.text}</em>}
            <ChatBubble bubble={bubbles[id] ?? null} side={edgeOf === 'first' ? 'up-start' : edgeOf === 'last' ? 'up-end' : 'up'} />
          </button>
        );
      })}
      {game.seats.map(id => !!game.bets[id] && !inName(id) && <div key={`bet${id}`} className="he-bet" data-mine={id === myId || undefined} data-at={`bet${id}`}>{bet(id)}</div>)}
      {pots.map((amount, i) => <div key={`pot${i}`} className={`he-pot ${pots.length > 1 ? 'small' : ''}`} data-at={`pot${i}`}>{i === 0 ? 'Pot' : 'Side'} {chips(amount)}</div>)}
    </>
  );
}
