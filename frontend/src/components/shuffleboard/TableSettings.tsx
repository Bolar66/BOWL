import { BOT_LEVELS, TARGETS, type BotLevel, type ShuffleboardSettings } from '../../../../shared/shuffleboard';

const TARGET_NAMES = ['Short', 'Classic', 'Long'];
const LEVEL_NAMES: Record<BotLevel, string> = { easy: 'Easy', fair: 'Fair', hard: 'Hard' };

// The settings of the lobby: how many points win, and in a solo game how well Otto plays
export default function TableSettings({ settings, solo, editable, hostName, onChange, onRules }: {
  settings: ShuffleboardSettings; solo: boolean; editable: boolean; hostName: string;
  onChange: (settings: Partial<ShuffleboardSettings>) => void; onRules: () => void;
}) {
  return (
    <section className={`card table-settings ${editable ? '' : 'readonly'}`}>
      <div className="section-head">
        <h2>Play to</h2>
        <button className="text-btn" onClick={onRules}>How to play</button>
      </div>
      <div className="big-choices" role="radiogroup" aria-label="Play to">
        {TARGETS.map((target, i) => (
          <button key={target} type="button" role="radio" aria-checked={settings.target === target} aria-label={`${TARGET_NAMES[i]}, ${target} points`} className={settings.target === target ? 'active' : ''} disabled={!editable} onClick={() => onChange({ target })}>
            <b>{target}</b><span>{TARGET_NAMES[i]}</span>
          </button>
        ))}
      </div>
      {solo && (
        <div className="setting">
          <span className="setting-label" id="otto-level">Otto is</span>
          <div className="seg" role="radiogroup" aria-labelledby="otto-level">
            {BOT_LEVELS.map(level => (
              <button key={level} type="button" role="radio" aria-checked={settings.level === level} className={settings.level === level ? 'active' : ''} onClick={() => onChange({ level })}>{LEVEL_NAMES[level]}</button>
            ))}
          </div>
        </div>
      )}
      {!editable && <p className="faint">{hostName} chooses the length.</p>}
    </section>
  );
}
