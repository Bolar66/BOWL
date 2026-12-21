// Lippuvisa: tasot, lisätavat ja asetusten sallitut arvot, joita sekä palvelin että käyttöliittymä
// käyttävät. Käyttöliittymän tekstit (nimet ja kuvaukset) ovat frontendissä, kysymysten arvonta palvelimella.

export type QuizLevel = 'tourist' | 'backpacker' | 'globetrotter' | 'lottery';
// Vaikeutukset ja kysymystavat: flagChoice = valitse lippu, reveal = pikselöity lippu tarkentuu,
// piece = laatat aukeavat, mirror = peilikuva, trueFalse = onko tämä oikea lippu
export type Extra = 'flagChoice' | 'reveal' | 'piece' | 'mirror' | 'trueFalse';

export const QUIZ_LEVELS: QuizLevel[] = ['tourist', 'backpacker', 'globetrotter', 'lottery'];
export const EXTRAS: Extra[] = ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse'];

export const isQuizLevel = (value: unknown): value is QuizLevel => QUIZ_LEVELS.includes(value as QuizLevel);

// Mitkä lisätavat tasolla voi valita (vaikeimmalla tasolla ei ole valintakysymyksiä)
export const LEVEL_EXTRAS: Record<QuizLevel, Extra[]> = {
  tourist: ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse'],
  backpacker: ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse'],
  globetrotter: ['reveal', 'piece', 'mirror'],
  lottery: ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse'],
};

export interface QuizSettings {
  level: QuizLevel;
  count: number;
  hints: number;
  extras: Extra[];
  choiceSeconds: number;
  writeSeconds: number;
}

// Valittavissa olevat arvot: palvelin hyväksyy vain nämä, ja asetusnäkymä näyttää samat vaihtoehdot
export const COUNT_OPTIONS = [10, 15, 20];
export const HINT_OPTIONS = [0, 1, 3, 5];
export const CHOICE_SECONDS = [5, 10, 15];
export const WRITE_SECONDS = [10, 20, 30];

export const MAX_PLAYERS = 8;
