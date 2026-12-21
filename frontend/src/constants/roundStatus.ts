// Pöydän ja valintanappien välissä näkyvä tilarivi: mitä pelissä tapahtuu juuri nyt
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
  hasPicked: boolean;
  pickCount: { picked: number; total: number } | null;
  playerCount: number;
  roundRunning: boolean;
}

// Tärkein ensin: tauko, uusinta, paljastus (ei tekstiä, tulos näkyy pöydällä), oma tilanne ja lopuksi ohje
export function roundStatus(s: RoundStatusInput): RoundStatus {
  if (s.paused) return { text: `Odotetaan, että ${s.waitingFor.join(', ')} palaa…`, kind: 'warn' };
  if (s.retryMessage) return { text: s.retryMessage, kind: 'warn' };
  if (s.isReveal) return { text: null, kind: 'info' };
  if (s.iAmDnf) return { text: 'Sydämet loppuivat — katsot tämän kierroksen sivusta', kind: 'info' };
  if (s.hasPicked) return { text: `Valinta lukittu · ${s.pickCount?.picked ?? 1}/${s.pickCount?.total ?? s.playerCount} valmiina`, kind: 'accent' };
  if (s.roundRunning) return { text: 'Valitse käsi ennen kuin aika loppuu', kind: 'info' };
  return { text: null, kind: 'info' };
}
