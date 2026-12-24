import { playersOf, type Side } from '../../../../shared/knockout';
import Avatar from '../Avatar';
import ChatBubble, { type BubbleData } from '../ChatBubble';
import GameTable, { type TablePlayer } from '../GameTable';
import { useLanded } from '../../constants/reveal';
import { playerIn, type CupPlayer, type CupRoom } from './types';

// The match on the table, the same one as in the other rooms of rock-paper-scissors
export default function CupMatch({ room, myId, left, bubbles }: { room: CupRoom; myId: number; left: number | null; bubbles: Record<number, BubbleData> }) {
  const { cup, phase, paused, settings } = room;
  const { shown, score, picked } = cup;
  // A walkover has no hands to show
  const isReveal = phase === 'shown' && !!shown && shown.through !== 'walkover';
  const landed = useLanded(isReveal);
  // Nobody has a better hand when lots are drawn
  const winner = shown && shown.through !== 'lots' ? shown.winner : null;
  const players = playersOf(cup.bracket, cup.match!).map((id, side): TablePlayer => {
    const player = playerIn(room, id);
    return {
      ...player,
      hearts: null,
      // The new point is added when the winning hand hits the table, not before
      wins: score[side as Side] - (isReveal && winner === side && !landed ? 1 : 0),
      isMe: id === myId,
      isConnected: player.connected,
      hasPicked: phase === 'pick' && (picked[side as Side] || (id === myId && room.myPick !== null)),
      isDnf: false,
      outOfDecider: false,
      isWinner: isReveal && winner === side,
      revealedSymbol: isReveal ? shown.hands[side as Side] : null,
      streak: 0,
      matchWins: 0,
      leaf: false,
      bubble: bubbles[id] ?? null,
    };
  });
  return (
    <GameTable
      players={players}
      winsRequired={settings.wins}
      countdown={phase === 'pick' && !paused ? left : null}
      endsAt={room.endsAt}
      totalMs={cup.clock?.totalMs ?? 0}
      paused={!!paused}
      isRevealPhase={isReveal}
      landed={landed}
      isDraw={winner === null}
      drawNotice={false}
    />
  );
}

// Those who watch, on the side of the player they believe in
export function Stands({ room, myId, bubbles }: { room: CupRoom; myId: number; bubbles: Record<number, BubbleData> }) {
  const { bracket, match, guesses, guessed } = room.cup;
  const playing = playersOf(bracket, match!);
  const people = room.players.filter(p => !p.isBot && p.connected && !playing.includes(p.userId));
  const sideOf = (p: CupPlayer): Side | null => (p.userId === myId ? room.myGuess : guesses?.[p.userId] ?? null);
  const inBreak = room.phase === 'break';
  // The own player is at the bottom of the table, and on the left here
  const order: Side[] = playing[1] === myId ? [1, 0] : [0, 1];
  const face = (p: CupPlayer) => (
    <span key={p.userId} className={`stand-face ${inBreak && !guessed.includes(p.userId) && !(p.userId === myId && room.myGuess !== null) ? 'thinking' : ''}`} title={p.username}>
      <Avatar player={p} size={26} />
      <ChatBubble bubble={bubbles[p.userId] ?? null} side="up" />
    </span>
  );
  if (inBreak) return <div className="ko-stands">{people.map(face)}</div>;
  return (
    <div className="ko-stands sides">
      {order.map(side => {
        const fans = people.filter(p => sideOf(p) === side);
        const name = playing[side] === myId ? 'you' : playerIn(room, playing[side]).username;
        return (
          <div key={side} aria-label={`${fans.length} for ${name}`} role="img">
            {fans.length > 0 && <small>for {name}</small>}{fans.map(face)}
          </div>
        );
      })}
    </div>
  );
}
