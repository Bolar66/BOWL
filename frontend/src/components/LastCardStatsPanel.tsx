import type { LastCardStats, StatsRange } from '../api/profile';
import { counted, percent } from '../constants/stats';
import QuizStatsPanel, { type QuizStatsRow } from './QuizStatsPanel';

// The statistics of Last Card for the own profile and a friend's
export default function LastCardStatsPanel({ stats, range, onRangeChange, own, loading }: {
  stats: LastCardStats; range: StatsRange; onRangeChange: (range: StatsRange) => void; own: boolean; loading?: boolean;
}) {
  const { games, wins, friendGames, friendWins, rounds, roundsWon } = stats;
  const row = (key: string, icon: QuizStatsRow['icon'], label: string, played: number, won: number): QuizStatsRow => ({
    key, icon, label, detail: played > 0 ? `${counted(played, 'game')}, ${percent(won, played)}% won` : null, best: played > 0 ? won : null,
  });
  return (
    <QuizStatsPanel
      numbers={[[games, '', 'Games'], [wins, '', 'Wins'], [rounds, '', 'Rounds'], [roundsWon, '', 'Rounds won']]}
      title="Who was at the table" bestLabel="Wins"
      rows={[row('friends', 'friends', 'With friends', friendGames, friendWins), row('bots', 'target', 'Against bots', games - friendGames, wins - friendWins)]}
      empty={range !== 'all' ? 'No games of Last Card in this period.' : own ? 'Play your first game of Last Card to see your stats here.' : 'No games of Last Card yet.'}
      range={range} onRangeChange={onRangeChange} loading={loading}
    />
  );
}
