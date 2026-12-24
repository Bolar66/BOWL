import type { Habit } from '../../../shared/mind';
import { SYMBOL_INFO } from '../constants/symbols';
import './HabitList.css';

const AFTER = { loss: 'After losing', win: 'After winning', draw: 'After a draw' };

function habitText({ what, hand, after }: Habit): string {
  if (what === 'favourite') return `You play ${SYMBOL_INFO[hand!]!.label.toLowerCase()} more than the others`;
  if (what === 'change') return 'You hardly ever play the same hand twice in a row';
  const does = { same: 'you play the same hand again', up: 'you move on in the order rock, paper, scissors', down: 'you move on in the order scissors, paper, rock' }[what];
  return `${AFTER[after!]}, ${does}`;
}

// The habits that the bowl has found: how often each one happens, and a line where plain luck would be
export default function HabitList({ habits }: { habits: Habit[] }) {
  return (
    <>
      <ul className="habits">
        {habits.map(h => (
          <li key={`${h.what}-${h.after ?? h.hand ?? ''}`}>
            <span>{habitText(h)}</span>
            <b>{Math.round(h.share * 100)}%</b>
            <span className="habit-bar" aria-hidden="true"><i style={{ width: `${h.share * 100}%` }} /><u style={{ left: `${h.luck * 100}%` }} /></span>
          </li>
        ))}
      </ul>
      <p className="faint habit-note">The line shows what plain luck would give.</p>
    </>
  );
}
