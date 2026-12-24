import type { IconName } from '../components/Icon';
import { LEVEL_EXTRAS, type Extra, type QuizLevel } from '../../../shared/flags';

// The texts of the flag quiz levels and extras for the user interface (the emoji is for the shared result). The levels, allowed extras and setting
// options are in the shared folder (shared/flags.ts); the questions are drawn on the server.
export { CHOICE_SECONDS, COUNT_OPTIONS, HINT_OPTIONS, WRITE_SECONDS, type Extra, type QuizLevel, type QuizSettings } from '../../../shared/flags';

const LEVEL_TEXTS: { value: QuizLevel; icon: IconName; emoji: string; label: string; text: string }[] = [
  { value: 'tourist', icon: 'suitcase', emoji: '🧳', label: 'Tourist', text: 'The best-known flags, four options' },
  { value: 'backpacker', icon: 'backpack', emoji: '🎒', label: 'Backpacker', text: 'Well-known and slightly harder, pick or type' },
  { value: 'globetrotter', icon: 'globe', emoji: '🌍', label: 'Globetrotter', text: 'Hard flags and territories, type the name' },
  { value: 'lottery', icon: 'dice', emoji: '🎲', label: 'Lottery', text: 'All flags and all kinds of questions mixed' },
];

export const LEVELS = LEVEL_TEXTS.map(l => ({ ...l, extras: LEVEL_EXTRAS[l.value] }));

export const LEVEL_BY_VALUE = Object.fromEntries(LEVELS.map(l => [l.value, l])) as Record<QuizLevel, (typeof LEVELS)[number]>;

export const EXTRAS: { value: Extra; label: string; text: string }[] = [
  { value: 'flagChoice', label: 'Pick the flag', text: 'A name and four flags' },
  { value: 'reveal', label: 'Pixelated', text: 'A blocky flag gets sharper' },
  { value: 'piece', label: 'Tiles', text: 'Tiles open up around the flag' },
  { value: 'mirror', label: 'Mirrored', text: 'The flag is mirrored or upside down' },
  { value: 'trueFalse', label: 'True or false', text: 'Is this the right flag?' },
  { value: 'neighbours', label: 'Neighbours', text: 'Countries next to it' },
];
