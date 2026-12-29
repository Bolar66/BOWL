import { potOf } from '../../../../shared/holdem';
import { hintFor, partOf, type Hint, type Move, type Part } from '../../cards/coach';
import type { HoldemRoom } from './types';
import { isShowing } from './words';

// What the bowl knows about the hand of this player: the same situation has the same key, so that the chances are counted only
// once for it. Null when there is nothing to advise about.
export function situationKey({ game, mine, phase }: HoldemRoom, myId: number): string | null {
  if (!game || !mine || mine.cards.length < 2 || !game.in.includes(myId) || phase === 'over') return null;
  const rivals = game.in.filter(id => id !== myId).map(id => game.raised[id] ?? 0);
  return JSON.stringify([mine.cards, game.shared, rivals, potOf(game), mine.can?.call ?? 0]);
}
export function adviceFor(key: string): Hint {
  const [own, shared, rivals, pot, toCall] = JSON.parse(key) as [string[], string[], number[], number, number];
  return hintFor({ own, shared, rivals, pot, toCall });
}
export const partNow = ({ game, phase }: HoldemRoom): Part => partOf(game?.shared.length ?? 0, isShowing(phase));

// The move that a hint recommends, as one of the buttons that the player has now
export function buttonFor(move: Move, canRaise: boolean): 'fold' | 'call' | 'raise' {
  if (move === 'fold') return 'fold';
  return (move === 'bet' || move === 'raise') && canRaise ? 'raise' : 'call';
}
