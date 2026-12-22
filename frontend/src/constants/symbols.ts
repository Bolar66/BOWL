import { RULES, type Mode } from '../../../shared/kpsl';

// User interface texts about hands and game modes. The rules (who beats whom) are in the shared folder
// (shared/kpsl.ts), from which the server also decides the rounds.
export { RULES, SYMBOLS_BY_MODE, rulesForMode } from '../../../shared/kpsl';
export type GameMode = Mode;

export const SYMBOL_INFO: Record<string, { emoji: string; label: string }> = {
  rock: { emoji: '✊', label: 'Rock' },
  paper: { emoji: '✋', label: 'Paper' },
  scissors: { emoji: '✌️', label: 'Scissors' },
  lizard: { emoji: '🦎', label: 'Lizard' },
  spock: { emoji: '🖖', label: 'Spock' },
};

export const MODE_LABEL: Record<GameMode, string> = {
  classic: 'Classic',
  extended: 'Lizard–Spock',
};

// Explains the result of a round: "✊ Rock crushes scissors"
export function explainWin(winningSymbol: string | null, losingSymbols: string[]): string | null {
  if (!winningSymbol) return null;
  const rule = RULES.find(r => r.from === winningSymbol && losingSymbols.includes(r.to));
  if (!rule) return null;
  return `${SYMBOL_INFO[rule.from]!.label} ${rule.verb} ${rule.object}`;
}
