import { useCallback, useState } from 'react';
import { getFlagRecords } from '../api/flags';
import Icon from '../components/Icon';
import GameMenu from '../components/GameMenu';
import SoloRecords from '../components/SoloRecords';
import { COUNT_OPTIONS, LEVELS, type QuizLevel } from '../constants/flags';

// The front page of the flag quiz. The records are for one level and length at a time.
export default function FlagMenu() {
  const [level, setLevel] = useState<QuizLevel>('tourist');
  const [count, setCount] = useState(10);
  const loadRecords = useCallback((token: string) => getFlagRecords(token, level, count), [level, count]);

  return (
    <GameMenu
      kind="flags"
      path="/flag-quiz"
      title="Flag Quiz"
      lead="Do you know the flags of the world? The faster you answer right, the more points you get."
      roomText="Create a room and invite your friends"
      soloText="Practise and set records"
      records={(
        <SoloRecords
          text="Best results on every level"
          noRecordsText="No results on this level yet. Play a solo game and set the first record!"
          load={loadRecords}
          filters={(
            <>
                <div className="seg level-seg" role="tablist" aria-label="Level">
                  {LEVELS.map(l => (
                    <button key={l.value} role="tab" aria-selected={level === l.value} className={level === l.value ? 'active' : ''} onClick={() => setLevel(l.value)} title={l.label} aria-label={l.label}>
                      <Icon name={l.icon} size={18} /><span className="level-seg-label">{l.label}</span>
                    </button>
                  ))}
                </div>
                <div className="seg" role="tablist" aria-label="Length">
                  {COUNT_OPTIONS.map(c => (
                    <button key={c} role="tab" aria-selected={count === c} className={count === c ? 'active' : ''} onClick={() => setCount(c)}>{c} flags</button>
                  ))}
                </div>
            </>
          )}
        />
      )}
    />
  );
}
