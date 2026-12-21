import { useState } from 'react';
import {
  CHOICE_SECONDS, COUNT_OPTIONS, EXTRAS, HINT_OPTIONS, LEVELS, LEVEL_BY_VALUE, WRITE_SECONDS, type QuizSettings,
} from '../../constants/flags';

function SettingSeg<T extends number>({ label, options, value, editable, onChange, format }: {
  label: string; options: T[]; value: T; editable: boolean; onChange: (v: T) => void; format?: (v: T) => string;
}) {
  return (
    <div className="setting-row">
      <span className="field-label">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map(o => (
          <button key={o} type="button" role="radio" aria-checked={value === o} className={value === o ? 'active' : ''} disabled={!editable} onClick={() => onChange(o)}>
            {format ? format(o) : o}
          </button>
        ))}
      </div>
    </div>
  );
}

// The game settings in the lobby: only the host can change them, the others see the choices
export default function FlagSettingsPanel({ settings, editable, practice, onChange }: {
  settings: QuizSettings; editable: boolean; practice?: boolean; onChange: (s: Partial<QuizSettings>) => void;
}) {
  const [more, setMore] = useState(false);
  const level = LEVEL_BY_VALUE[settings.level];
  const activeExtras = settings.extras.filter(e => level.extras.includes(e)).length;
  return (
    <section className={`card flag-settings ${editable ? '' : 'readonly'}`}>
      <div className="section-head"><h2>Asetukset</h2>{!editable && <span className="faint">host valitsee</span>}</div>
      <div className="level-grid" role="radiogroup" aria-label="Taso">
        {LEVELS.map(l => (
          <button
            key={l.value}
            type="button"
            role="radio"
            aria-checked={settings.level === l.value}
            className={`level-card ${settings.level === l.value ? 'active' : ''}`}
            disabled={!editable}
            onClick={() => onChange({ level: l.value })}
          >
            <span className="level-emoji" aria-hidden="true">{l.emoji}</span>
            <b>{l.label}</b>
            <span>{l.text}</span>
          </button>
        ))}
      </div>

      {!practice && (
        <SettingSeg label="Lippuja" options={COUNT_OPTIONS} value={settings.count} editable={editable} onChange={(count) => onChange({ count })} />
      )}
      <SettingSeg label="Vinkkejä per pelaaja" options={HINT_OPTIONS} value={settings.hints} editable={editable} onChange={(hints) => onChange({ hints })} format={(h) => (h === 0 ? 'Pois' : String(h))} />

      <button type="button" className="more-settings" onClick={() => setMore(m => !m)} aria-expanded={more}>
        <span>Lisää asetuksia</span>
        <span className="faint">{settings.choiceSeconds} s / {settings.writeSeconds} s · {activeExtras} lisätapaa {more ? '▴' : '▾'}</span>
      </button>

      {more && (
        <>
          <SettingSeg label="Aikaa monivalintaan" options={CHOICE_SECONDS} value={settings.choiceSeconds} editable={editable} onChange={(choiceSeconds) => onChange({ choiceSeconds })} format={(s) => `${s} s`} />
          <SettingSeg label="Aikaa kirjoittamiseen" options={WRITE_SECONDS} value={settings.writeSeconds} editable={editable} onChange={(writeSeconds) => onChange({ writeSeconds })} format={(s) => `${s} s`} />
          <div className="setting-row">
            <span className="field-label">Lisätavat</span>
            <div className="extra-grid">
              {EXTRAS.map(e => {
                const allowed = level.extras.includes(e.value);
                const on = allowed && settings.extras.includes(e.value);
                return (
                  <button
                    key={e.value}
                    type="button"
                    className={`extra-toggle ${on ? 'on' : ''}`}
                    disabled={!editable || !allowed}
                    aria-pressed={on}
                    onClick={() => onChange({ extras: on ? settings.extras.filter(x => x !== e.value) : [...settings.extras, e.value] })}
                  >
                    <b>{on ? '✓ ' : ''}{e.label}</b>
                    <span>{allowed ? e.text : 'Ei tällä tasolla'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
