import BowlArt from './BowlArt';

export type StatsGame = 'kpsl' | 'flags';

// The game picker for statistics in the profile
export default function GameSwitch({ value, onChange }: { value: StatsGame; onChange: (game: StatsGame) => void }) {
  return (
    <div className="seg game-switch" role="tablist" aria-label="Peli">
      <button role="tab" aria-selected={value === 'kpsl'} className={value === 'kpsl' ? 'active' : ''} onClick={() => onChange('kpsl')}><BowlArt pieces="kpsl" />Kivi, paperi, sakset</button>
      <button role="tab" aria-selected={value === 'flags'} className={value === 'flags' ? 'active' : ''} onClick={() => onChange('flags')}><BowlArt pieces="flags" />Lippuvisa</button>
    </div>
  );
}
