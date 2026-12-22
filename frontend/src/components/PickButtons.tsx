import { SYMBOL_INFO, SYMBOLS_BY_MODE, type GameMode } from '../constants/symbols';
import { useNumberKeys } from '../hooks/useNumberKeys';
import KeyHint from './KeyHint';

interface PickButtonsProps {
  mode: GameMode;
  onPick: (symbol: string) => void;
  disabled: boolean;
  pickedSymbol: string | null;
}

// The hands of the player as cards. A closed button is marked with aria-disabled and not disabled, so that a
// keyboard user does not lose the focus after every pick.
export default function PickButtons({ mode, onPick, disabled, pickedSymbol }: PickButtonsProps) {
  const symbols = SYMBOLS_BY_MODE[mode];
  // Keys 1–5 in the order of the buttons (rock, paper, scissors, lizard, Spock)
  useNumberKeys(symbols.map(symbol => () => onPick(symbol)), !disabled);

  return (
    <div className={`picks picks-${symbols.length}`} role="group" aria-label="Valitse käsi">
      {symbols.map((symbol, i) => {
        const info = SYMBOL_INFO[symbol]!;
        const isPicked = pickedSymbol === symbol;
        const state = isPicked ? 'picked' : pickedSymbol ? 'dimmed' : disabled ? 'inactive' : '';
        return (
          <button
            key={symbol}
            className={`pick ${state}`}
            onClick={() => { if (!disabled) onPick(symbol); }}
            aria-disabled={disabled}
            aria-pressed={isPicked}
            aria-keyshortcuts={String(i + 1)}
          >
            <span className="pick-emoji">{info.emoji}</span>
            <span className="pick-label">{info.label}</span>
            <KeyHint k={i + 1} />
          </button>
        );
      })}
    </div>
  );
}
