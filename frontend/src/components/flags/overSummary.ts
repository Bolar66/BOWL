import type { FlagOver } from './types';

type Standing = FlagOver['standings'][number];

// How a flag quiz ended, from the point of view of one player. A game with only one player (a solo game, or a
// room where nobody else came) has a score but no winner.
export function overSummary(over: FlagOver, myUserId: number | undefined): { title: string; winners: Standing[]; alone: boolean; iWon: boolean } {
  const me = over.standings.find(s => s.userId === myUserId);
  const alone = over.practice || over.standings.length <= 1;
  if (alone) return { title: `${(me?.score ?? 0).toLocaleString('fi-FI')} pistettä`, winners: [], alone, iWon: false };

  // Equal points share the same place, so there can be more than one winner
  const winners = over.standings.filter(s => s.placement === 1);
  const iWon = winners.some(w => w.userId === myUserId);
  let title: string;
  if (winners.length === 1) title = iWon ? 'Voitit!' : `${winners[0]!.username} voitti`;
  else if (winners.length === over.standings.length) title = 'Tasapeli';
  else title = iWon ? 'Jaettu voitto' : `${winners.map(w => w.username).join(' ja ')} jakoivat voiton`;
  return { title, winners, alone, iWon };
}
