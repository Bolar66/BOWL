import { LEVEL_EXTRAS, type Extra, type QuizLevel } from '../../../shared/flags';

// The texts of the flag quiz levels and extras for the user interface. The levels, allowed extras and setting
// options are in the shared folder (shared/flags.ts); the questions are drawn on the server.
export { CHOICE_SECONDS, COUNT_OPTIONS, HINT_OPTIONS, WRITE_SECONDS, type Extra, type QuizLevel, type QuizSettings } from '../../../shared/flags';

const LEVEL_TEXTS: { value: QuizLevel; emoji: string; label: string; text: string }[] = [
  { value: 'tourist', emoji: '🧳', label: 'Turisti', text: 'Tunnetuimmat liput, neljä vaihtoehtoa' },
  { value: 'backpacker', emoji: '🎒', label: 'Reppureissaaja', text: 'Tunnetut ja vähän vaikeammat, valitse tai kirjoita' },
  { value: 'globetrotter', emoji: '🌍', label: 'Maailmanmatkaaja', text: 'Vaikeat liput ja alueet, kirjoita nimi' },
  { value: 'lottery', emoji: '🎲', label: 'Arpajaiset', text: 'Kaikki liput ja kaikki tavat sekaisin' },
];

export const LEVELS = LEVEL_TEXTS.map(l => ({ ...l, extras: LEVEL_EXTRAS[l.value] }));

export const LEVEL_BY_VALUE = Object.fromEntries(LEVELS.map(l => [l.value, l])) as Record<QuizLevel, (typeof LEVELS)[number]>;

export const EXTRAS: { value: Extra; label: string; text: string }[] = [
  { value: 'flagChoice', label: 'Valitse lippu', text: 'Maan nimi ja neljä lippua' },
  { value: 'reveal', label: 'Pikselöity', text: 'Karkea lippu tarkentuu' },
  { value: 'piece', label: 'Laatat', text: 'Laattoja aukeaa ympäri lippua' },
  { value: 'mirror', label: 'Peilikuva', text: 'Lippu on peilattu tai ylösalaisin' },
  { value: 'trueFalse', label: 'Totta vai tarua', text: 'Onko tämä oikea lippu?' },
];
