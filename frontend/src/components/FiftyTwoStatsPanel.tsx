import type { FiftyTwoStats, StatsRange } from '../api/profile';
import { counted, percent } from '../constants/stats';
import QuizStatsPanel, { type QuizStatsRow } from './QuizStatsPanel';

// The statistics of 52 for the own profile and a friend's
export default function FiftyTwoStatsPanel({ stats, range, onRangeChange, own, loading }: {
  stats: FiftyTwoStats; range: StatsRange; onRangeChange: (range: StatsRange) => void; own: boolean; loading?: boolean;
}) {
  const { games, wins, friendGames, friendWins, handsWon, tricksWon } = stats;
  const row = (key: string, icon: QuizStatsRow['icon'], label: string, played: number, won: number): QuizStatsRow => ({
    key, icon, label, detail: played > 0 ? `${counted(played, 'game')}, ${percent(won, played)}% won` : null, best: played > 0 ? won : null,
  });
  return (
    <QuizStatsPanel
      numbers={[[games, '', 'Games'], [wins, '', 'Wins'], [handsWon, '', 'Hands won'], [tricksWon, '', 'Last tricks']]}
      title="Who was at the table" bestLabel="Wins"
      rows={[row('friends', 'friends', 'With friends', friendGames, friendWins), row('bots', 'target', 'Against bots', games - friendGames, wins - friendWins)]}
      empty={range !== 'all' ? 'No games of 52 in this period.' : own ? 'Play your first game of 52 to see your stats here.' : 'No games of 52 yet.'}
      range={range} onRangeChange={onRangeChange} loading={loading}
    />
  );
}
