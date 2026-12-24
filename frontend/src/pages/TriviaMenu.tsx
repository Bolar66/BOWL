import { useCallback, useState } from 'react';
import { TRIVIA_COUNTS } from '../../../shared/trivia';
import { getTriviaRecords } from '../api/trivia';
import GameMenu from '../components/GameMenu';
import SoloRecords from '../components/SoloRecords';
import { SHOW_NAME } from '../constants/trivia';

// The front page of the trivia show. The records are for one length at a time.
export default function TriviaMenu() {
  const [count, setCount] = useState(TRIVIA_COUNTS[0]!);
  const loadRecords = useCallback((token: string) => getTriviaRecords(token, count), [count]);

  return (
    <GameMenu
      kind="trivia"
      path="/trivia"
      title={SHOW_NAME}
      lead="A trivia show in a TV studio, hosted by a bowl. Pick your topics, win the pots and steal the ones that others miss."
      roomText={<>Create a room for <span className="nowrap">2–6 players</span></>}
      soloText="Practise and set records"
      records={(
        <SoloRecords
          text="Best solo results"
          noRecordsText={`No results with ${count} questions yet. Play a solo game and set the first record!`}
          load={loadRecords}
          filters={(
            <div className="seg" role="tablist" aria-label="Length">
              {TRIVIA_COUNTS.map(c => (
                <button key={c} role="tab" aria-selected={count === c} className={count === c ? 'active' : ''} onClick={() => setCount(c)}>{c}<span className="sr-only"> questions</span></button>
              ))}
            </div>
          )}
        />
      )}
    />
  );
}
