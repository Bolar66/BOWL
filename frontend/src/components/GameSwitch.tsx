import BowlArt from './BowlArt';

export type StatsGame = 'kpsl' | 'flags' | 'trivia' | 'last-card' | 'fifty-two' | 'holdem';

const GAMES: [StatsGame, string][] = [['kpsl', 'Rock Paper Scissors'], ['flags', 'Flag Quiz'], ['trivia', 'Brain Bowl'], ['last-card', 'Last Card'], ['fifty-two', '52'], ['holdem', 'Texas Hold’em']];

// The game picker for statistics in the profile
export default function GameSwitch({ value, onChange }: { value: StatsGame; onChange: (game: StatsGame) => void }) {
  return (
    <div className="seg game-switch" role="tablist" aria-label="Game">
      {GAMES.map(([game, name]) => (
        <button key={game} role="tab" aria-selected={value === game} className={value === game ? 'active' : ''} onClick={() => onChange(game)}>
          <BowlArt pieces={game} />{name}
        </button>
      ))}
    </div>
  );
}
