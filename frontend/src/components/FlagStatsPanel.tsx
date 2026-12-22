import type { FlagStatRow, StatsRange } from '../api/profile';
import Icon from './Icon';
import { LEVELS } from '../constants/flags';

const RANGES: [StatsRange, string][] = [['all', 'All'], ['last5', 'Last 5'], ['last20', 'Last 20'], ['30d', '30 days']];

function percent(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

// Flag quiz statistics for the own profile and a friend's: a summary, and results by level with records
export default function FlagStatsPanel({ stats, range, onRangeChange, own, loading }: {
  stats: FlagStatRow[];
  range: StatsRange;
  onRangeChange: (range: StatsRange) => void;
  own: boolean;
  loading?: boolean;
}) {
  const total = stats.reduce((acc, r) => ({
    games: acc.games + r.games,
    wins: acc.wins + r.wins,
    correct: acc.correct + r.correct,
    questions: acc.questions + r.questions,
    answerMs: acc.answerMs + (r.avgAnswerMs ?? 0) * r.correct,
  }), { games: 0, wins: 0, correct: 0, questions: 0, answerMs: 0 });
  const avgSeconds = total.correct > 0 ? (total.answerMs / total.correct / 1000).toFixed(1) : '–';

  return (
    <div className={`stats-panel ${loading ? 'loading' : ''}`}>
      <section className="stat-grid">
        <div className="stat"><span className="stat-num">{total.games}</span><span className="stat-label">Games</span></div>
        <div className="stat"><span className="stat-num">{total.wins}</span><span className="stat-label">Wins</span></div>
        <div className="stat"><span className="stat-num">{percent(total.correct, total.questions)}<small>%</small></span><span className="stat-label">Right</span></div>
        <div className="stat"><span className="stat-num">{avgSeconds}{avgSeconds !== '–' && <small> s</small>}</span><span className="stat-label">Answer time</span></div>
      </section>

      <div className="setting">
        <span className="setting-label">Period</span>
        <div className="seg" role="radiogroup" aria-label="Period">
          {RANGES.map(([v, text]) => (
            <button key={v} type="button" role="radio" aria-checked={range === v} className={range === v ? 'active' : ''} onClick={() => onRangeChange(v)}>{text}</button>
          ))}
        </div>
      </div>

      <section className="card">
        <div className="section-head"><h2>Levels</h2><span className="faint">solo record</span></div>
        {total.games === 0 ? (
          <p className="muted empty-stats">
            {range !== 'all' ? 'No flag quiz games in this period.' : own ? 'Play your first flag quiz to see your stats here.' : 'No flag quiz games yet.'}
          </p>
        ) : (
          <ul className="level-stats">
            {LEVELS.map(l => {
              const row = stats.find(r => r.level === l.value);
              return (
                <li key={l.value} className={row ? '' : 'empty'}>
                  <Icon name={l.icon} size={26} />
                  <span className="level-stats-main">
                    <b>{l.label}</b>
                    <span className="faint">{row ? `${row.games} ${row.games === 1 ? 'game' : 'games'}, ${percent(row.correct, row.questions)}% right` : 'Not played'}</span>
                  </span>
                  <b className="level-stats-best">{row?.bestSolo != null ? row.bestSolo.toLocaleString('en-GB') : '–'}</b>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
