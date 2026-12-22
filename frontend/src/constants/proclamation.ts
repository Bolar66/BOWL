// The text announcing a round: who won and with which rule
export interface Proclamation {
  // A small heading above, e.g. "Round winner" or "Shared win"
  eyebrow: string | null;
  // The parts of the title: single names are kept whole (no line break in the middle of a name)
  names: string[];
  sub: string | null;
  tone: 'won' | 'lost' | 'draw';
}

export function roundProclamation(winners: string[], isDraw: boolean, myUsername: string, explanation: string | null): Proclamation {
  if (isDraw || winners.length === 0) return { eyebrow: null, names: ['Draw'], sub: 'New round', tone: 'draw' };
  const iWon = winners.includes(myUsername);
  if (winners.length === 1) {
    return iWon
      ? { eyebrow: null, names: ['You win!'], sub: explanation, tone: 'won' }
      : { eyebrow: 'Round winner', names: [winners[0]!], sub: explanation, tone: 'lost' };
  }
  // A shared win: the own name comes first as "You"
  const names = iWon ? ['You', ...winners.filter(w => w !== myUsername)] : winners;
  return { eyebrow: 'Shared win', names, sub: explanation, tone: iWon ? 'won' : 'lost' };
}
