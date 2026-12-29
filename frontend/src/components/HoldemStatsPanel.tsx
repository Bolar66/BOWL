import type { HoldemStats, StatsRange } from '../api/profile';
import { counted, percent } from '../constants/stats';
import QuizStatsPanel, { type QuizStatsRow } from './QuizStatsPanel';

// The statistics of Texas hold'em for the own profile and a friend's
export default function HoldemStatsPanel({ stats, range, onRangeChange, own, loading }: {
  stats: HoldemStats; range: StatsRange; onRangeChange: (range: StatsRange) => void; own: boolean; loading?: boolean;
}) {
  const { games, wins, friendGames, friendWins, hands, potsWon, biggestPot } = stats;
  const row = (key: string, icon: QuizStatsRow['icon'], label: string, played: number, won: number): QuizStatsRow => ({
    key, icon, label, detail: played > 0 ? `${counted(played, 'game')}, ${percent(won, played)}% won` : null, best: played > 0 ? won : null,
  });
  return (
    <QuizStatsPanel
      numbers={[[games, '', 'Games'], [wins, '', 'Wins'], [potsWon, '', `Pots won in ${counted(hands, 'hand')}`], [biggestPot, '', 'Biggest pot']]}
      title="Who was at the table" bestLabel="Wins"
      rows={[row('friends', 'friends', 'With friends', friendGames, friendWins), row('bots', 'target', 'Against bots', games - friendGames, wins - friendWins)]}
      empty={range !== 'all' ? 'No games of Texas Hold’em in this period.' : own ? 'Play your first game of Texas Hold’em to see your stats here.' : 'No games of Texas Hold’em yet.'}
      range={range} onRangeChange={onRangeChange} loading={loading}
    />
  );
}
