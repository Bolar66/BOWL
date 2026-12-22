import type { StatsRange } from '../api/profile';
import Icon, { type IconName } from './Icon';

const RANGES: [StatsRange, string][] = [['all', 'All'], ['last5', 'Last 5'], ['last20', 'Last 20'], ['30d', '30 days']];

export interface QuizStatsRow {
  key: string;
  icon: IconName;
  label: string;
  // Nothing if this has not been played
  detail: string | null;
  best: number | null;
}

// The statistics of a quiz game for the own profile and a friend's: a summary, and results by row with records
export default function QuizStatsPanel({ total, title, bestLabel, rows, empty, range, onRangeChange, loading }: {
  total: { games: number; wins: number; right: number; seconds: string | null };
  title: string;
  // What the number at the end of a row is
  bestLabel: string;
  rows: QuizStatsRow[];
  empty: string;
  range: StatsRange;
  onRangeChange: (range: StatsRange) => void;
  loading?: boolean;
}) {
  return (
    <div className={`stats-panel ${loading ? 'loading' : ''}`}>
      <section className="stat-grid">
        <div className="stat"><span className="stat-num">{total.games}</span><span className="stat-label">Games</span></div>
        <div className="stat"><span className="stat-num">{total.wins}</span><span className="stat-label">Wins</span></div>
        <div className="stat"><span className="stat-num">{total.right}<small>%</small></span><span className="stat-label">Right</span></div>
        <div className="stat"><span className="stat-num">{total.seconds ?? '–'}{total.seconds && <small> s</small>}</span><span className="stat-label">Answer time</span></div>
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
        <div className="section-head"><h2>{title}</h2><span className="faint">{bestLabel}</span></div>
        {total.games === 0 ? (
          <p className="muted empty-stats">{empty}</p>
        ) : (
          <ul className="level-stats">
            {rows.map(r => (
              <li key={r.key} className={r.detail ? '' : 'empty'}>
                <Icon name={r.icon} size={26} />
                <span className="level-stats-main">
                  <b>{r.label}</b>
                  <span className="faint">{r.detail ?? 'Not played'}</span>
                </span>
                <b className="level-stats-best">{r.best?.toLocaleString('en-GB') ?? '–'}</b>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
