// Kierroksen julistuksen teksti: kuka voitti ja millä säännöllä
export interface Proclamation {
  // Pieni yläotsikko, esim. "Kierroksen voittaja" tai "Jaettu voitto"
  eyebrow: string | null;
  // Otsikon osat: yksittäiset nimet pidetään kokonaisina (ei rivinvaihtoa nimen keskelle)
  names: string[];
  sub: string | null;
  tone: 'won' | 'lost' | 'draw';
}

export function roundProclamation(winners: string[], isDraw: boolean, myUsername: string, explanation: string | null): Proclamation {
  if (isDraw || winners.length === 0) return { eyebrow: null, names: ['Tasapeli'], sub: 'Uusi kierros', tone: 'draw' };
  const iWon = winners.includes(myUsername);
  if (winners.length === 1) {
    return iWon
      ? { eyebrow: null, names: ['Voitit!'], sub: explanation, tone: 'won' }
      : { eyebrow: 'Kierroksen voittaja', names: [winners[0]!], sub: explanation, tone: 'lost' };
  }
  // Jaettu voitto: oma nimi ensin "Sinä"-muodossa
  const names = iWon ? ['Sinä', ...winners.filter(w => w !== myUsername)] : winners;
  return { eyebrow: 'Jaettu voitto', names, sub: explanation, tone: iWon ? 'won' : 'lost' };
}
