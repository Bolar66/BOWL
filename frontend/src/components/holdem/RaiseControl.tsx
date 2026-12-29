import { useState } from 'react';
import { CHIP, type HoldemView, type Options } from '../../../../shared/holdem';
import { chips, raiseWord, sizesOf } from './words';

// How much to bet or raise: the usual sizes with one press, and any other amount with the slider or its ends
export default function RaiseControl({ game, myId, can, busy, onRaise, onClose }: {
  game: HoldemView; myId: number; can: Options & { raise: NonNullable<Options['raise']> }; busy: boolean; onRaise: (to: number) => void; onClose: () => void;
}) {
  const { from, most } = can.raise;
  const [chosen, setChosen] = useState(from);
  const to = Math.min(most, Math.max(from, chosen));
  const sizes = sizesOf(game, myId, can);
  const word = raiseWord(game);
  const step = Math.max(CHIP, game.blinds.big);
  return (
    <div className="he-raise" role="group" aria-label={`How much to ${word.toLowerCase()}`}>
      <div className="he-sizes">
        {sizes.map(size => <button key={size.name} aria-pressed={to === size.to} onClick={() => setChosen(size.to)}>{size.name}<small>{chips(size.to)}</small></button>)}
      </div>
      <div className="he-slide">
        <button aria-label={`${step} less`} disabled={to <= from} onClick={() => setChosen(to - step)}>−</button>
        <input
          type="range" min={from} max={most} step={CHIP} value={to} aria-label="The whole amount in front of you" aria-valuetext={to === most ? `All in, ${chips(to)}` : chips(to)}
          style={{ '--part': `${most === from ? 100 : ((to - from) / (most - from)) * 100}%` } as React.CSSProperties} onChange={e => setChosen(Number(e.target.value))}
        />
        <button aria-label={`${step} more`} disabled={to >= most} onClick={() => setChosen(to + step)}>+</button>
      </div>
      <div className="he-acts two">
        <button className="he-btn" onClick={onClose}>Back</button>
        <button className="he-btn main" disabled={busy} onClick={() => onRaise(to)}>{to === most ? 'All in' : word === 'Bet' ? 'Bet' : 'Raise to'}<small>{chips(to)}</small></button>
      </div>
    </div>
  );
}
