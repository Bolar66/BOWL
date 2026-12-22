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
