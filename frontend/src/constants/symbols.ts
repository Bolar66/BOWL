import { RULES, type Mode } from '../../../shared/kpsl';

// Kättä ja pelimuotoa koskevat käyttöliittymätekstit. Säännöt (kuka voittaa kenet) ovat jaetussa
// kansiossa (shared/kpsl.ts), josta myös palvelin ratkaisee kierrokset.
export { RULES, SYMBOLS_BY_MODE, rulesForMode } from '../../../shared/kpsl';
export type GameMode = Mode;

export const SYMBOL_INFO: Record<string, { emoji: string; label: string }> = {
  rock: { emoji: '✊', label: 'Kivi' },
  paper: { emoji: '✋', label: 'Paperi' },
  scissors: { emoji: '✌️', label: 'Sakset' },
  lizard: { emoji: '🦎', label: 'Lisko' },
  spock: { emoji: '🖖', label: 'Spock' },
};

export const MODE_LABEL: Record<GameMode, string> = {
  classic: 'Klassinen',
  extended: 'Lisko–Spock',
};

// Selittää kierroksen tuloksen: "✊ Kivi murskaa ✌️ Sakset"
export function explainWin(winningSymbol: string | null, losingSymbols: string[]): string | null {
  if (!winningSymbol) return null;
  const rule = RULES.find(r => r.from === winningSymbol && losingSymbols.includes(r.to));
  if (!rule) return null;
  return `${SYMBOL_INFO[rule.from]!.label} ${rule.verb} ${rule.object}`;
}
