import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUNDS_FOR_STYLE, type PlayingStyle as Style } from '../../../shared/mind';
import { getPlayingStyle } from '../api/practice';
import HabitList from './HabitList';

// How easy the player is to read in rock-paper-scissors, counted in the same way as the bowl of the practice game guesses. It is
// shown only in the own profile, because a friend could win with it.
export default function PlayingStyle({ token }: { token: string }) {
  const [style, setStyle] = useState<Style | null>(null);
  useEffect(() => {
    let left = false;
    // The rest of the profile works without this
    getPlayingStyle(token).then(data => { if (!left) setStyle(data); }).catch(() => {});
    return () => { left = true; };
  }, [token]);
  if (!style) return null;

  const missing = ROUNDS_FOR_STYLE - style.rounds;
  const { readable, habits } = style;
  return (
    <section className="card playing-style">
      <div className="section-head">
        <h2>Can you be read?</h2>
        <span className="faint">Only you see this</span>
      </div>
      {missing > 0 ? (
        <p className="muted">{missing === 1 ? 'One more round' : `${missing} more rounds`} of Classic, and the bowl can tell how you play.</p>
      ) : (
        <>
          <p className="muted">{verdict(readable)}</p>
          {habits.length > 0 ? <HabitList habits={habits} /> : <p className="muted">No clear habits were found in your last {style.rounds} rounds.</p>}
        </>
      )}
      <Link className="btn btn-secondary btn-block" to="/rps/practice">Practise against the bowl</Link>
    </section>
  );
}

function verdict(readable: number | null): string {
  if (readable === null) return 'The bowl can’t find anything to go by in your hands.';
  const share = `The bowl would have guessed ${Math.round(readable * 100)}% of your hands. Plain luck gives 33%.`;
  if (readable >= 0.45) return `You are easy to read. ${share}`;
  if (readable >= 0.38) return `You are a little predictable. ${share}`;
  return `You are hard to read. ${share}`;
}
