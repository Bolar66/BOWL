import { roundsFor, TRIVIA_COUNTS, type TriviaSettings } from '../../../../shared/trivia';

const NAMES = ['Short', 'Normal', 'Long'];

// The length and the pace of the game. Everyone picks a topic equally often, so the number of questions depends on the players.
export default function TriviaSettingsPanel({ settings, players, editable, hostName, onChange, onRules }: {
  settings: TriviaSettings; players: number; editable: boolean; hostName: string; onChange: (settings: TriviaSettings) => void; onRules: () => void;
}) {
  return (
    <section className={`card trivia-settings ${editable ? '' : 'readonly'}`}>
      <div className="section-head">
        <h2>Questions</h2>
        <button className="text-btn" onClick={onRules}>How to play</button>
      </div>
      <div className="big-choices" role="radiogroup" aria-label="Questions">
        {TRIVIA_COUNTS.map((count, i) => {
          const rounds = roundsFor(count, Math.max(1, players));
          return (
            <button key={count} type="button" role="radio" aria-checked={settings.count === count} aria-label={`${NAMES[i]}, ${rounds} questions`} className={settings.count === count ? 'active' : ''} disabled={!editable} onClick={() => onChange({ ...settings, count })}>
              <b>{rounds}</b><span>{NAMES[i]}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button" className={`explain-toggle ${settings.explain ? 'on' : ''}`} role="switch" aria-checked={settings.explain} disabled={!editable}
        onClick={() => onChange({ ...settings, explain: !settings.explain })}
      >
        <span><b>Explanations aloud</b><small>The host tells why the answer is right</small></span>
        <span className="switch"><span /></span>
      </button>
      {!editable && <p className="faint">{hostName} chooses these.</p>}
    </section>
  );
}
