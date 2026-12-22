import { useState } from 'react';
import Icon from '../Icon';
import Modal from '../Modal';
import SetupRow from '../SetupRow';
import { COMPACT, useMedia } from '../../hooks/useMedia';
import {
  CHOICE_SECONDS, COUNT_OPTIONS, EXTRAS, HINT_OPTIONS, LEVELS, LEVEL_BY_VALUE, WRITE_SECONDS, type QuizSettings,
} from '../../constants/flags';

function SettingSeg<T extends number>({ label, options, value, editable, onChange, format }: {
  label: string; options: T[]; value: T; editable: boolean; onChange: (v: T) => void; format?: (v: T) => string;
}) {
  return (
    <div className="setting">
      <span className="setting-label">{label}</span>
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

// The game settings in the lobby: only the host can change them, the others see the choices. On a phone the
// level is on the page and the rest in a dialog, so that the whole room fits on the screen.
export default function FlagSettingsPanel({ settings, editable, solo, hostName, onChange, onRules }: {
  settings: QuizSettings; editable: boolean; solo: boolean; hostName: string; onRules: () => void; onChange: (s: Partial<QuizSettings>) => void;
}) {
  const [more, setMore] = useState(false);
  const compact = useMedia(COMPACT);
  const level = LEVEL_BY_VALUE[settings.level];
  const activeExtras = settings.extras.filter(e => level.extras.includes(e)).length;

  const levels = (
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
          <Icon name={l.icon} size={26} />
          <b>{l.label}</b>
          <span>{l.text}</span>
        </button>
      ))}
    </div>
  );
  const basics = (
    <>
      <SettingSeg label="Lippuja" options={COUNT_OPTIONS} value={settings.count} editable={editable} onChange={(count) => onChange({ count })} />
      <SettingSeg label="Vinkkejä jokaiselle" options={HINT_OPTIONS} value={settings.hints} editable={editable} onChange={(hints) => onChange({ hints })} format={(h) => (h === 0 ? 'Pois' : String(h))} />
    </>
  );
  const details = (
    <>
      <SettingSeg label="Aikaa monivalintaan" options={CHOICE_SECONDS} value={settings.choiceSeconds} editable={editable} onChange={(choiceSeconds) => onChange({ choiceSeconds })} format={(s) => `${s} s`} />
      <SettingSeg label="Aikaa kirjoittamiseen" options={WRITE_SECONDS} value={settings.writeSeconds} editable={editable} onChange={(writeSeconds) => onChange({ writeSeconds })} format={(s) => `${s} s`} />
      <div className="setting">
        <span className="setting-label">Lisätavat</span>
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
                <b>{e.label}{on && <Icon name="check" size={16} />}</b>
                <span>{allowed ? e.text : 'Ei tällä tasolla'}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );

  if (compact) {
    const hints = settings.hints === 0 ? 'ei vinkkejä' : `${settings.hints} ${settings.hints === 1 ? 'vinkki' : 'vinkkiä'}`;
    return (
      <section className={`flag-settings compact ${solo ? 'solo' : ''} ${editable ? '' : 'readonly'}`}>
        {levels}
        <SetupRow summary={`${settings.count} lippua, ${hints}`} rulesLabel="Näin pisteet lasketaan" onOpen={() => setMore(true)} onRules={onRules} />
        <Modal open={more} label="Asetukset" onBackdrop={() => setMore(false)}>
          <h2 className="sheet-title">Asetukset</h2>
          {!editable && <p className="sheet-sub">{hostName} valitsee asetukset.</p>}
          <div className="setting-lines">{basics}{details}</div>
          <button className="btn btn-primary btn-block" onClick={() => setMore(false)}>Valmis</button>
        </Modal>
      </section>
    );
  }

  return (
    <section className={`card flag-settings ${editable ? '' : 'readonly'}`}>
      <div className="section-head">
        <h2>Taso</h2>
        {editable ? <button className="text-btn" onClick={onRules}>Näin pisteet lasketaan</button> : <span className="faint">{hostName} valitsee</span>}
      </div>
      {levels}
      {basics}
      <button type="button" className={`disclosure ${more ? 'open' : ''}`} onClick={() => setMore(m => !m)} aria-expanded={more}>
        <span className="disclosure-text">
          <b>Ajat ja lisätavat</b>
          <span>Aikaa {settings.choiceSeconds} s, kirjoittamiseen {settings.writeSeconds} s, lisätapoja {activeExtras}</span>
        </span>
        <Icon name="down" />
      </button>
      {more && details}
    </section>
  );
}
