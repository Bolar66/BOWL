// The status line between the table and the pick buttons: what is happening in the game right now
export interface RoundStatus {
  text: string | null;
  kind: 'info' | 'warn' | 'accent';
}

export interface RoundStatusInput {
  paused: boolean;
  waitingFor: string[];
  retryMessage: string;
  isReveal: boolean;
  iAmDnf: boolean;
  // A deciding round between other players
  outOfDecider: boolean;
  hasPicked: boolean;
  pickCount: { picked: number; total: number } | null;
  playerCount: number;
  roundRunning: boolean;
}

export interface MissedRound {
  names: string[];
  // Those of them who had no heart left to lose
  noHearts?: string[];
  // With two players the round is played again
  retry: boolean;
}

// Who did not pick in time, and what follows from it. Short, because on a phone a second line makes the table smaller in the
// middle of the result.
export function missedText({ names, noHearts = [], retry }: MissedRound, myName: string): string {
  const list = (who: string[]) => [...(who.includes(myName) ? ['you'] : []), ...who.filter(n => n !== myName)].join(' and ');
  const does = (who: string[], verb: string) => `${list(who)} ${verb}${who.length === 1 && who[0] !== myName ? 's' : ''}`;
  const lostHeart = names.filter(n => !noHearts.includes(n));
  if (lostHeart.length === 0) return `Out of time and hearts: ${does(noHearts, retry ? 'lose' : 'sit')} ${retry ? 'the round' : 'out'}`;
  if (retry) return `Out of time: ${does(lostHeart, 'lose')} a heart. Try again!`;
  return `Out of time: a random hand cost ${list(lostHeart)} a heart${noHearts.length > 0 ? `, ${does(noHearts, 'sit')} out` : ''}`;
}

// The most important first: a pause, a replay, the reveal (no text, the result is on the table), the player's
// own situation, and last the instruction
export function roundStatus(s: RoundStatusInput): RoundStatus {
  if (s.paused) return { text: `Waiting for ${s.waitingFor.join(', ')} to come back…`, kind: 'warn' };
  if (s.retryMessage) return { text: s.retryMessage, kind: 'warn' };
  if (s.isReveal) return { text: null, kind: 'info' };
  if (s.outOfDecider) return { text: 'You’re watching the tiebreaker', kind: 'info' };
  if (s.iAmDnf) return { text: 'Out of hearts. You’re watching this round.', kind: 'info' };
  if (s.hasPicked) return { text: `Locked in, ${s.pickCount?.picked ?? 1}/${s.pickCount?.total ?? s.playerCount} ready`, kind: 'accent' };
  if (s.roundRunning) return { text: 'Pick a hand before time runs out', kind: 'info' };
  return { text: null, kind: 'info' };
}
