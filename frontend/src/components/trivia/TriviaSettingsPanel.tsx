import { countsOf, questionsIn, TRIVIA_GAMES, type TriviaGame, type TriviaSettings } from '../../../../shared/trivia';
import { GAME_NAMES } from '../../constants/trivia';

const NAMES = ['Short', 'Normal', 'Long'];
const TAGLINES: Record<TriviaGame, string> = {
  pots: 'Pick topics, win pots and steal the ones that others miss.',
  ten: 'One question, ten answers. Open the right ones, or stop in time.',
};

// The game, its length and its pace
export default function TriviaSettingsPanel({ settings, players, editable, hostName, onChange, onRules }: {
  settings: TriviaSettings; players: number; editable: boolean; hostName: string; onChange: (settings: TriviaSettings) => void; onRules: () => void;
}) {
  const { game } = settings;
  return (
    <section className={`card trivia-settings ${editable ? '' : 'readonly'}`}>
      <div className="section-head">
        <div className="seg game-seg" role="radiogroup" aria-label="Game">
          {TRIVIA_GAMES.map(name => (
            <button key={name} type="button" role="radio" aria-checked={game === name} className={game === name ? 'active' : ''} disabled={!editable} onClick={() => onChange({ ...settings, game: name })}>{GAME_NAMES[name]}</button>
          ))}
        </div>
        <button className="text-btn" onClick={onRules}>How to play</button>
      </div>
      <p className="game-tagline">{TAGLINES[game]}</p>
      <div className="big-choices" role="radiogroup" aria-label="Questions">
        {countsOf(game).map((count, i) => {
          const rounds = questionsIn(game, count, players);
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
