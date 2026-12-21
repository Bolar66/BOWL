import { useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import Icon from '../Icon';

const ROWS = ['QWERTYUIOPÅ', 'ASDFGHJKLÖÄ', 'ZXCVBNM'];
// Holding the erase key goes on erasing
const REPEAT_AFTER_MS = 400, REPEAT_EVERY_MS = 70;

// A key works when the finger lands on it, so that two thumbs can type at the same time. The click of a
// screen reader or a keyboard comes without a finger (detail 0).
function Key({ label, className = '', repeat = false, disabled, onPress, children }: {
  label?: string; className?: string; repeat?: boolean; disabled: boolean; onPress: () => void; children: ReactNode;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (disabled) clearTimeout(timer.current); }, [disabled]);

  function press(e: PointerEvent) {
    // The focus stays in the field
    e.preventDefault();
    if (disabled) return;
    onPress();
    if (!repeat) return;
    const again = () => { onPress(); timer.current = setTimeout(again, REPEAT_EVERY_MS); };
    timer.current = setTimeout(again, REPEAT_AFTER_MS);
  }

  return (
    <button
      type="button"
      className={`key ${className}`}
      aria-label={label}
      disabled={disabled}
      onPointerDown={press}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onClick={(e: MouseEvent) => { if (e.detail === 0) onPress(); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

// The keyboard of the typed questions on a touch screen. An iPhone opens its own keyboard only after a tap on
// the field, and it would cover half of the question; this one is in its place from the start.
export default function TouchKeyboard({ disabled, canSubmit, hintsLeft, onKey, onErase, onHint }: {
  disabled: boolean;
  canSubmit: boolean;
  // null: no hint for this question
  hintsLeft: number | null;
  onKey: (key: string) => void;
  onErase: () => void;
  onHint: () => void;
}) {
  return (
    <div className="flag-keys" role="group" aria-label="Näppäimistö">
      {ROWS.map((row, i) => (
        <div key={row} className="key-row">
          {i === 2 && (hintsLeft !== null
            ? <Key className="wide" label={`Näytä alkukirjain, ${hintsLeft} vinkkiä jäljellä`} disabled={disabled} onPress={onHint}><Icon name="bulb" size={18} />{hintsLeft}</Key>
            : <span className="key-gap" />)}
          {[...row].map(key => <Key key={key} disabled={disabled} onPress={() => onKey(key)}>{key}</Key>)}
          {i === 2 && <Key className="wide" label="Pyyhi" repeat disabled={disabled} onPress={onErase}><Icon name="erase" size={22} /></Key>}
        </div>
      ))}
      <div className="key-row last">
        <Key className="space" disabled={disabled} onPress={() => onKey(' ')}>Väli</Key>
        <button className="btn btn-primary" type="submit" disabled={!canSubmit} onPointerDown={(e) => e.preventDefault()}>Vastaa</button>
      </div>
    </div>
  );
}
