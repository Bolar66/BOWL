import { Fragment } from 'react';
import KpslDiagram from './KpslDiagram';
import './RulesList.css';
import { SYMBOLS_BY_MODE, SYMBOL_INFO, rulesForMode, type GameMode } from '../constants/symbols';

// One row for each hand. In the bigger mode a hand beats two others, and both are in the same sentence:
// "Paperi peittää kiven ja kumoaa Spockin". A repeated verb is said once.
export default function RulesList({ mode }: { mode: GameMode }) {
  const rules = rulesForMode(mode);
  return (
    <div className={`rules ${mode}`}>
      {mode === 'extended' && <KpslDiagram />}
      <ul className="rules-list">
        {SYMBOLS_BY_MODE[mode].map(hand => {
          const beats = rules.filter(r => r.from === hand);
          return (
            <li key={hand}>
              <span className="rule-emoji">{SYMBOL_INFO[hand]!.emoji}</span>
              <span>
                <b>{SYMBOL_INFO[hand]!.label}</b>
                {beats.map((r, i) => (
                  <Fragment key={r.to}>
                    {i > 0 && ' ja'}{r.verb !== beats[i - 1]?.verb && ` ${r.verb}`} <span className="muted">{r.object}</span>
                  </Fragment>
                ))}
              </span>
              {beats.length === 1 && <span className="rule-emoji faded">{SYMBOL_INFO[beats[0]!.to]!.emoji}</span>}
            </li>
          );
        })}
      </ul>
      <p className="rules-note">Jos useampi pääsee tavoitteeseen samalla kierroksella, he pelaavat voitosta ratkaisukierroksen.</p>
    </div>
  );
}
