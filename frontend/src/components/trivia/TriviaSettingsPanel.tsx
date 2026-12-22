import { roundsFor, TRIVIA_COUNTS, type TriviaSettings } from '../../../../shared/trivia';

const NAMES = ['Short', 'Normal', 'Long'];

// The length of the game. Everyone picks a topic equally often, so the number of questions depends on the players.
export default function TriviaSettingsPanel({ settings, players, editable, hostName, onChange, onRules }: {
  settings: TriviaSettings; players: number; editable: boolean; hostName: string; onChange: (settings: TriviaSettings) => void; onRules: () => void;
}) {
  return (
    <section className={`card trivia-settings ${editable ? '' : 'readonly'}`}>
      <div className="section-head">
        <h2>Questions</h2>
        <button className="text-btn" onClick={onRules}>How the show works</button>
      </div>
      <div className="trivia-lengths" role="radiogroup" aria-label="Questions">
        {TRIVIA_COUNTS.map((count, i) => {
          const rounds = roundsFor(count, Math.max(1, players));
          return (
            <button key={count} type="button" role="radio" aria-checked={settings.count === count} aria-label={`${NAMES[i]}, ${rounds} questions`} className={settings.count === count ? 'active' : ''} disabled={!editable} onClick={() => onChange({ count })}>
              <b>{rounds}</b><span>{NAMES[i]}</span>
            </button>
          );
        })}
      </div>
      {!editable && <p className="faint">{hostName} chooses the length.</p>}
    </section>
  );
}
