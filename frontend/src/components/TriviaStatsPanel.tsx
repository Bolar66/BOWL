import { TRIVIA_COUNTS } from '../../../shared/trivia';
import type { StatsRange, TriviaStatRow } from '../api/profile';
import { counted, percent, quizNumbers, sum } from '../constants/stats';
import QuizStatsPanel from './QuizStatsPanel';

// Brain Bowl statistics: games with friends, and solo games by length. The best score of a solo game is the same record as
// on the front page of the game.
export default function TriviaStatsPanel({ stats, range, own, ...rest }: {
  stats: TriviaStatRow[]; range: StatsRange; onRangeChange: (range: StatsRange) => void; own: boolean; loading?: boolean;
}) {
  const answered = sum(stats, r => r.answered);
  const pots = stats.filter(r => r.game !== 'ten');
  const ten = stats.filter(r => r.game === 'ten');
  const friends = pots.find(r => r.soloCount === null);
  return (
    <QuizStatsPanel
      {...rest}
      range={range}
      numbers={quizNumbers({
        games: sum(stats, r => r.games), wins: sum(stats, r => r.wins), right: percent(sum(stats, r => r.correct), sum(stats, r => r.questions)),
        seconds: answered > 0 ? (sum(stats, r => r.answerMs) / answered / 1000).toFixed(1) : null,
      })}
      title="Shows"
      bestLabel="best score"
      rows={[
        {
          key: 'friends', icon: 'friends', label: 'With friends', best: friends?.best ?? null,
          detail: friends ? `${counted(friends.games, 'game')}, ${counted(friends.wins, 'win')}, ${percent(friends.correct, friends.questions)}% right` : null,
        },
        ...TRIVIA_COUNTS.map(count => {
          const row = pots.find(r => r.soloCount === count);
          return {
            key: String(count), icon: 'target' as const, label: `Solo, ${count} questions`, best: row?.best ?? null,
            detail: row ? `${counted(row.games, 'game')}, ${percent(row.correct, row.questions)}% right` : null,
          };
        }),
        // All of its games on one row, and only if there are any
        ...(ten.length > 0 ? [{
          key: 'ten', icon: 'dice' as const, label: 'Ten Bowls', best: Math.max(...ten.map(r => r.best)),
          detail: `${counted(sum(ten, r => r.games), 'game')}, ${percent(sum(ten, r => r.correct), sum(ten, r => r.questions))}% right`,
        }] : []),
      ]}
      empty={range !== 'all' ? 'No Brain Bowl games in this period.' : own ? 'Play your first Brain Bowl to see your stats here.' : 'No Brain Bowl games yet.'}
    />
  );
}
