import type { QuestionKind } from './trivia';

// The speech of the host of the trivia show. The server gives every step at least the time that its lines need, and the
// browser shows the steps by the same numbers, so the host is never cut off.

// How long the recorded lines last in milliseconds (frontend/public/voice). A test compares these with the files.
export const LINE_MS = {
  welcome: 4760, 'welcome-back': 2670, 'solo-start': 2890, 'solo-last': 2460, 'solo-end': 2550, 'solo-record': 2700,
  'story-rivals': 3100, 'story-new': 2500, 'last-round': 2910, opener: 2120, 'open-guess': 2720, 'open-guess-now': 1790, 'open-answer': 2600,
  'open-buzz': 3320, 'buzz-early': 2550, 'open-luck': 2360, 'start-me': 3150, 'start-other': 4020, 'rules-1': 5530,
  'rules-2': 4930, 'chips-first': 8890, 'chips-1': 1550, 'chips-2': 1570, 'chip-fast-me': 3320, 'chip-last-me': 3560,
  'chip-last-other': 3200, 'secret-1': 2430, 'secret-2': 1570, 'my-turn-1': 2050, 'my-turn-2': 3030,
  'my-turn-3': 2240, 'again-me': 2240, 'again-other': 2190, 'their-turn-1': 2000, 'their-turn-2': 3080,
  'their-turn-3': 2480, 'pick-solo-1': 1810, 'pick-solo-2': 1710, 'too-slow': 2290, 'pick-safe': 1590,
  'pick-safe-2': 2600, 'pick-mid': 1470, 'pick-mid-2': 2150, 'pick-mid-3': 1190, 'pick-big': 2240, 'pick-big-2': 2770,
  'pick-big-3': 1260, 'boost-me': 2360, 'boost-other': 1350, closest: 2670, 'pick-right': 3920, order: 1500,
  clues: 3470, 'clue-next': 1090, 'clue-last': 1690, 'true-false': 1230, 'locked-1': 2390, 'locked-2': 2310,
  'locked-3': 2150, 'right-1': 780, 'right-2': 1380, 'right-3': 1740, partly: 2650, near: 1830, exact: 2150,
  'wrong-1': 1930, 'wrong-2': 1590, 'time-up': 750, 'nobody-knew': 2070, 'everybody-knew': 2290, 'streak-3': 3440,
  'streak-5': 2840, 'streak-other': 2310, 'secret-open': 2670, 'pot-mine': 1590, 'pot-theirs': 1620,
  'pot-i-steal': 2870, 'pot-stolen': 2240, 'pot-kept': 4040, 'pot-kept-last': 2870, 'lead-me': 1230, 'lead-new': 1210,
  'win-me': 4160, 'win-other': 2070, 'win-tie': 1880, 'topic-finland': 800, 'topic-world': 1020, 'topic-history': 750,
  'ten-rules-1': 3820, 'ten-rules-2': 5810, 'ten-rules-me': 6010, 'ten-right-1': 1570, 'ten-right-2': 2050, 'ten-right-3': 2740,
  'ten-wrong-1': 2380, 'ten-wrong-2': 2410, 'ten-wrong-3': 2980, 'ten-stop-1': 2000, 'ten-stop-2': 2360, 'ten-rest': 1880, 'ten-all': 2290,
  'topic-science': 850, 'topic-culture': 750, 'topic-sport': 800, 'topic-food': 990,
} as const;

export type Line = keyof typeof LINE_MS;

// Between two sentences: a phone needs a moment to start a recording, and the listener needs a breath
export const BREATH_MS = 450;

// How long it takes to say lines one after another
export const said = (...lines: readonly Line[]) => lines.reduce((ms, line) => ms + LINE_MS[line] + BREATH_MS, 0);
// The same for a place where the host says one of these
export const saidOne = (...lines: readonly Line[]) => Math.max(...lines.map(line => said(line)));

// What the players have to do. True or false is said every time, the others when the kind comes for the first time.
export function helpLines(kind: QuestionKind, first: boolean, alone: boolean): Line[] {
  if (kind === 'trueFalse') return ['true-false'];
  if (!first) return [];
  if (kind === 'number') return alone ? [] : ['closest'];
  if (kind === 'pick') return ['pick-right'];
  if (kind === 'order') return ['order'];
  if (kind === 'clues') return ['clues'];
  return [];
}

// A recorded question (q) or explanation of an answer (e) has a name that is made from its text (FNV-1a). If a text is
// changed later, its old recording is not found, so the host never reads a wrong one.
export const nameOfText = (text: string) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
};
export const voiceOf = (text: string, folder: 'q' | 'e' = 'q') => `${folder}/${nameOfText(text)}`;
