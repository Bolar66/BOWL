import { standingsOf } from '../../../../shared/lastCard';
import CardOver, { type OverProps } from '../cards/CardOver';
import { many, playerIn } from '../cards/types';
import type { LastCardRoomInfo } from './types';

export default function LastCardOver(props: OverProps<LastCardRoomInfo>) {
  const { game, players, settings: { target } } = props.room;
  if (!game?.result) return null;
  const { result, scores, won, round } = game;
  const rows = standingsOf(target, scores, result).map(({ userId, place, points }) => ({
    player: playerIn(props.room, userId), place, score: points, left: !players.some(p => p.userId === userId),
    detail: target > 0 ? many(won[userId] ?? 0, 'round') : many(result.hands[userId]!.length, 'card'),
  }));
  return <CardOver {...props} rows={rows} text={target > 0 ? `${many(round, 'round')}, the first to ${target} points` : 'The points are what was left in the hands'} />;
}
