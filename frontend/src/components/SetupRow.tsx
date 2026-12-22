import Icon from './Icon';

// The settings of a waiting room on a phone: what is chosen now, with the rest one tap away, so the whole
// room fits on the screen. The same row for both games.
export default function SetupRow({ summary, rulesLabel, onOpen, onRules }: {
  summary: string; rulesLabel: string; onOpen: () => void; onRules: () => void;
}) {
  return (
    <div className="setup-row">
      <button type="button" className="setup-open" onClick={onOpen}>
        <span className="disclosure-text"><b>Asetukset</b><span>{summary}</span></span>
        <Icon name="next" />
      </button>
      <button type="button" className="setup-rules" onClick={onRules} aria-label={rulesLabel} title={rulesLabel}><Icon name="book" size={22} /></button>
    </div>
  );
}
