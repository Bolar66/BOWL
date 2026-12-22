import BowlArt from './BowlArt';

export type StatsGame = 'kpsl' | 'flags';

// The game picker for statistics in the profile
export default function GameSwitch({ value, onChange }: { value: StatsGame; onChange: (game: StatsGame) => void }) {
  return (
    <div className="seg game-switch" role="tablist" aria-label="Game">
      <button role="tab" aria-selected={value === 'kpsl'} className={value === 'kpsl' ? 'active' : ''} onClick={() => onChange('kpsl')}><BowlArt pieces="kpsl" />Rock Paper Scissors</button>
      <button role="tab" aria-selected={value === 'flags'} className={value === 'flags' ? 'active' : ''} onClick={() => onChange('flags')}><BowlArt pieces="flags" />Flag Quiz</button>
    </div>
  );
}
