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
  if (s.paused) return { text: `Odotetaan, että ${s.waitingFor.join(', ')} palaa…`, kind: 'warn' };
  if (s.retryMessage) return { text: s.retryMessage, kind: 'warn' };
  if (s.isReveal) return { text: null, kind: 'info' };
  if (s.outOfDecider) return { text: 'Katsot ratkaisukierrosta sivusta', kind: 'info' };
  if (s.iAmDnf) return { text: 'Sydämet loppuivat — katsot tämän kierroksen sivusta', kind: 'info' };
  if (s.hasPicked) return { text: `Valinta lukittu, ${s.pickCount?.picked ?? 1}/${s.pickCount?.total ?? s.playerCount} valmiina`, kind: 'accent' };
  if (s.roundRunning) return { text: 'Valitse käsi ennen kuin aika loppuu', kind: 'info' };
  return { text: null, kind: 'info' };
}
