import BowlArt from './BowlArt';

export type StatsGame = 'kpsl' | 'flags' | 'trivia';

const GAMES: [StatsGame, string][] = [['kpsl', 'Rock Paper Scissors'], ['flags', 'Flag Quiz'], ['trivia', 'Brain Bowl']];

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
