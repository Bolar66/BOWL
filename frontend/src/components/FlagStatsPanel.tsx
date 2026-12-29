import type { FlagStatRow, StatsRange } from '../api/profile';
import { LEVELS } from '../constants/flags';
import { counted, percent, quizNumbers, sum } from '../constants/stats';
import QuizStatsPanel from './QuizStatsPanel';

// Flag quiz statistics: results by level with solo records
export default function FlagStatsPanel({ stats, range, own, ...rest }: {
  stats: FlagStatRow[]; range: StatsRange; onRangeChange: (range: StatsRange) => void; own: boolean; loading?: boolean;
}) {
  const correct = sum(stats, r => r.correct);
  const answerMs = sum(stats, r => (r.avgAnswerMs ?? 0) * r.correct);
  return (
    <QuizStatsPanel
      {...rest}
      range={range}
      numbers={quizNumbers({
        games: sum(stats, r => r.games), wins: sum(stats, r => r.wins), right: percent(correct, sum(stats, r => r.questions)),
        seconds: correct > 0 ? (answerMs / correct / 1000).toFixed(1) : null,
      })}
      title="Levels"
      bestLabel="solo record"
      rows={LEVELS.map(l => {
        const row = stats.find(r => r.level === l.value);
        return {
          key: l.value, icon: l.icon, label: l.label, best: row?.bestSolo ?? null,
          detail: row ? `${counted(row.games, 'game')}, ${percent(row.correct, row.questions)}% right` : null,
        };
      })}
      empty={range !== 'all' ? 'No flag quiz games in this period.' : own ? 'Play your first flag quiz to see your stats here.' : 'No flag quiz games yet.'}
    />
  );
}
