import { standingsOf } from '../../../../shared/fiftyTwo';
import CardOver, { type OverProps } from '../cards/CardOver';
import { many, playerIn } from '../cards/types';
import type { FiftyTwoRoomInfo } from './types';

export default function FiftyTwoOver(props: OverProps<FiftyTwoRoomInfo>) {
  const { game, players } = props.room;
  if (!game) return null;
  const flush = game.results.some(({ what }) => what === 'straight flush');
  const rows = standingsOf(game.scores, game.results).map(({ userId, place, points }) => ({
    player: playerIn(props.room, userId), place, score: points, left: !players.some(p => p.userId === userId),
  }));
  const shared = rows.filter(({ place }) => place === 1).length > 1;
  return <CardOver {...props} rows={rows} text={flush ? 'A straight flush wins the whole game at once' : `${many(game.deal, 'deal')} to 52 points${shared ? ', and a shared victory' : ''}`} />;
}
