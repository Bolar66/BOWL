import { STACK, standingsOf } from '../../../../shared/holdem';
import CardOver, { type OverProps } from '../cards/CardOver';
import { many, playerIn } from '../cards/types';
import type { HoldemRoomInfo } from './types';
import { chips, scoreText } from './words';

export default function HoldemOver(props: OverProps<HoldemRoomInfo>) {
  const { game, players } = props.room;
  if (!game) return null;
  const tournament = game.of === null;
  const rows = standingsOf(game.scores, game.out).map(({ userId, place, score }) => ({
    player: playerIn(props.room, userId), place, score: tournament && userId in game.out ? 'Out' : scoreText(score, tournament), left: !players.some(p => p.userId === userId),
    detail: !tournament && game.stacks[userId] ? many(game.stacks[userId], 'new stack') : undefined,
  }));
  const all = STACK * game.seats.length;
  const text = tournament
    ? Object.values(game.scores).includes(all) ? `All ${chips(all)} chips in ${many(game.hand, 'hand')}` : `The most chips after ${many(game.hand, 'hand')}`
    : `${many(game.hand, 'hand')}, and this is what everybody won or lost`;
  return <CardOver {...props} rows={rows} text={text} />;
}
