import { useState } from 'react';
import { motion } from 'framer-motion';
import type { ProfileStats, StatsRange } from '../api/profile';
import { percent } from '../constants/stats';
import { MODE_LABEL, SYMBOL_INFO, SYMBOLS_BY_MODE } from '../constants/symbols';

type ModeView = 'all' | 'classic' | 'extended';
type OpponentView = 'all' | 'players' | 'bots';

const RANGES: [StatsRange, string][] = [['all', 'All'], ['last5', 'Last 5'], ['last20', 'Last 20'], ['30d', '30 days']];

// Filters the statistics by the chosen game mode and type of opponent, and adds them up
function summarize(stats: ProfileStats, view: ModeView, opponents: OpponentView) {
  const matches = (row: { mode: string; vsBots: boolean }) =>
    (view === 'all' || row.mode === view) &&
    (opponents === 'all' || (opponents === 'bots') === row.vsBots);

  const games = stats.games.filter(matches);
  const symbols = new Map<string, { count: number; wins: number; decided: number }>();
  for (const s of stats.symbols.filter(matches)) {
    const prev = symbols.get(s.symbol) ?? { count: 0, wins: 0, decided: 0 };
    symbols.set(s.symbol, { count: prev.count + s.count, wins: prev.wins + s.wins, decided: prev.decided + (s.decided ?? s.count) });
  }
  return {
    games: games.reduce((n, g) => n + g.games, 0),
    wins: games.reduce((n, g) => n + g.wins, 0),
    roundWins: games.reduce((n, g) => n + g.roundWins, 0),
    symbols,
  };
}

function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string; options: [T, string, number?][]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div className="setting">
      <span className="setting-label">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map(([v, text, count]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>
            {text}
            {count !== undefined && <span className="seg-count"> {count}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

// Statistics for the own profile and a friend's: time range, game mode, opponents, picks and latest games
export default function StatsPanel({ stats, range, onRangeChange, own, loading }: {
  stats: ProfileStats;
  range: StatsRange;
  onRangeChange: (range: StatsRange) => void;
  own: boolean;
  loading?: boolean;
}) {
  const [view, setView] = useState<ModeView>('all');
  const [opponentView, setOpponentView] = useState<OpponentView>('all');

  const shown = summarize(stats, view, opponentView);
  // Lizard and Spock are shown when looking at Lizard–Spock games, or when such games have been played
  const playedExtended = stats.games.some(g => g.mode === 'extended');
  const symbolOrder = view === 'classic' || (view === 'all' && !playedExtended) ? SYMBOLS_BY_MODE.classic : SYMBOLS_BY_MODE.extended;
  const symbolRows = symbolOrder.map(symbol => ({
    symbol, count: shown.symbols.get(symbol)?.count ?? 0, wins: shown.symbols.get(symbol)?.wins ?? 0, decided: shown.symbols.get(symbol)?.decided ?? 0,
  }));
  // The three opponents with the most games won against them (real players only)
  const topOpponents = [...stats.opponents
    .filter(o => view === 'all' || o.mode === view)
    .reduce((map, o) => {
      const prev = map.get(o.username) ?? { username: o.username, games: 0, wins: 0 };
      map.set(o.username, { username: o.username, games: prev.games + o.games, wins: prev.wins + o.wins });
      return map;
    }, new Map<string, { username: string; games: number; wins: number }>())
    .values()]
    .sort((a, b) => b.wins - a.wins || b.games - a.games)
    .slice(0, 3);
  const countFor = (mode: ModeView) => stats.games.filter(g => mode === 'all' || g.mode === mode).reduce((n, g) => n + g.games, 0);
  const recentShown = stats.recent.filter(g =>
    (view === 'all' || g.mode === view) && (opponentView === 'all' || (opponentView === 'bots') === g.vsBots));
  const totalPicks = symbolRows.reduce((sum, r) => sum + r.count, 0);
  const totalRoundWins = symbolRows.reduce((sum, r) => sum + r.wins, 0);
  const totalDecided = symbolRows.reduce((sum, r) => sum + r.decided, 0);
  const favorite = totalPicks > 0 ? [...symbolRows].sort((a, b) => b.count - a.count)[0] : null;

  return (
    <div className={`stats-panel ${loading ? 'loading' : ''}`}>
      <section className="stat-grid">
        <div className="stat"><span className="stat-num">{shown.games}</span><span className="stat-label">Games</span></div>
        <div className="stat"><span className="stat-num">{shown.wins}</span><span className="stat-label">Wins</span></div>
        <div className="stat"><span className="stat-num">{percent(shown.wins, shown.games)}<small>%</small></span><span className="stat-label">Win rate</span></div>
        <div className="stat"><span className="stat-num">{shown.roundWins}</span><span className="stat-label">Round wins</span></div>
      </section>

      <Segmented label="Period" options={RANGES} value={range} onChange={onRangeChange} />
      <Segmented
        label="Mode"
        options={[['all', 'All'], ['classic', MODE_LABEL.classic!, countFor('classic')], ['extended', MODE_LABEL.extended!, countFor('extended')]]}
        value={view}
        onChange={setView}
      />
      <Segmented
        label="Opponents"
        options={[['all', 'All'], ['players', 'Players'], ['bots', 'Bots']]}
        value={opponentView}
        onChange={setOpponentView}
      />

      {stats.knockout && stats.knockout.cups > 0 && (
        <section className="card">
          <div className="section-head">
            <h2>Knockout</h2>
            <span className="faint">{stats.knockout.won} of {stats.knockout.cups} {stats.knockout.cups === 1 ? 'cup' : 'cups'} won</span>
          </div>
          {stats.knockout.guesses > 0 && <p className="muted">{own ? 'You guessed' : 'Guessed'} {stats.knockout.right} of {stats.knockout.guesses} matches right while watching.</p>}
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2>{own ? 'Your picks' : 'Picks'}</h2>
          {favorite && <span className="faint">Favourite: {SYMBOL_INFO[favorite.symbol]?.emoji} {SYMBOL_INFO[favorite.symbol]?.label}</span>}
        </div>
        {totalPicks === 0 ? (
          <p className="muted empty-stats">
            {range !== 'all'
              ? 'No games in this period.'
              : view === 'extended'
                ? (own ? 'You haven’t played Lizard–Spock yet. Try it next!' : 'No Lizard–Spock games yet.')
                : (own ? 'Play your first game to see which hands you like the most.' : 'No games yet.')}
          </p>
        ) : (
          <ul className="pick-stats">
            {symbolRows.map(r => (
              <li key={r.symbol}>
                <span className="pick-stats-emoji">{SYMBOL_INFO[r.symbol]?.emoji}</span>
                <div className="pick-stats-body">
                  <div className="pick-stats-top">
                    <span>{SYMBOL_INFO[r.symbol]?.label}</span>
                    <span className="faint">picked {percent(r.count, totalPicks)}%, won {percent(r.wins, r.decided)}%</span>
                  </div>
                  <div className="score-bar">
                    <motion.div
                      className="score-fill"
                      style={{ background: favorite?.symbol === r.symbol ? 'var(--text)' : undefined }}
                      initial={{ width: 0 }}
                      animate={{ width: `${percent(r.count, totalPicks)}%` }}
                      transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {totalDecided > 0 && (
          <p className="faint pick-stats-foot">Decided rounds: {totalDecided}, won {percent(totalRoundWins, totalDecided)}%</p>
        )}
      </section>

      {own && opponentView !== 'bots' && (
        <section className="card">
          <div className="section-head">
            <h2>Most wins against</h2>
            <span className="faint">friends</span>
          </div>
          {topOpponents.length === 0 ? (
            <p className="muted empty-stats">Play against friends to see who you beat the most.</p>
          ) : (
            <ol className="opponents">
              {topOpponents.map((o, i) => (
                <li key={o.username}>
                  <span className={`rank ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
                  <span className="opponent-name">{o.username}</span>
                  <span className="opponent-score">
                    <b>{o.wins}</b> {o.wins === 1 ? 'win' : 'wins'} <span className="faint">in {o.games} {o.games === 1 ? 'game' : 'games'}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {recentShown.length > 0 && (
        <section className="card">
          <div className="section-head"><h2>Latest games</h2></div>
          <ul className="recent-list">
            {recentShown.map(g => (
              <li key={g.id}>
                <span className={`result-pill ${g.won ? 'won' : ''}`}>{g.won ? 'Win' : 'Loss'}</span>
                <span className="recent-main">
                  {MODE_LABEL[g.mode] ?? g.mode}{g.vsBots ? ', bots' : ''}
                  <span className="recent-detail">{g.myWins}/{g.winsRequired} rounds{!g.won && g.winner ? `, winner ${g.winner}` : ''}</span>
                </span>
                <span className="faint recent-date">{new Date(g.playedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
