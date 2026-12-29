import type { HoldemView } from '../../../shared/holdem';

// So many pots have a place of their own on the table: the main pot, and the side pots after it
const POTS = 3;
export function shownPots({ pots }: Pick<HoldemView, 'pots'>): number[] {
  const amounts = pots.map(p => p.amount);
  return amounts.length <= POTS ? amounts : [...amounts.slice(0, POTS - 1), amounts.slice(POTS - 1).reduce((a, b) => a + b, 0)];
}
