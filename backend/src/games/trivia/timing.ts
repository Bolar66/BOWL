import type { OpeningKind, QuestionKind } from '../../../../shared/trivia';

// How long the players have for each kind of question. The clues share their time evenly.
const ANSWER_MS: Record<QuestionKind, number> = {
  choice: 15_000, number: 20_000, order: 30_000, pick: 25_000, clues: 21_000, trueFalse: 10_000,
};

// The lengths of the steps of a trivia game in milliseconds. In a module of its own, so that the tests can play a
// whole game in seconds.
export const TIMING = {
  // The show opens: the players rise on the stage and the host says welcome. The host is quicker the next time in the
  // same room, and with a player alone.
  start: 10_400,
  again: 6_500,
  soloStart: 5_000,
  // The host tells about the opening contest first
  openingIntro: { guess: 5_200, buzzer: 5_600, luck: 0 } as Record<OpeningKind, number>,
  // The contest itself: looking into the bowl, guessing the balls, the wait before the green light (drawn between the
  // two), pressing the button, and the draw
  look: 3_600,
  guess: 12_000,
  green: [2_200, 4_800] as [number, number],
  press: 3_000,
  luck: 7_000,
  // The result of the contest and the order of the turns. The balls are counted aloud first.
  order: { guess: 12_400, buzzer: 6_800, luck: 7_800 } as Record<OpeningKind, number>,
  // In the first game of a room the host tells about the pots before the first chip, and about the secret chips when
  // they can be used for the first time
  rules: 11_000,
  secretRules: 4_000,
  // Dropping chips in the pots: a player who has earned one needs more time than one who only may hide a secret one
  earnedChips: 12_000,
  secretChips: 8_000,
  // Choosing the topic and weighing the pots; after this the bowl draws one
  topic: 12_000,
  // The chosen ball flies to the big screen, which shows the topic and its pot
  picked: 4_200,
  // The question is on the big screen before the clock starts, so that nobody has to hurry with reading
  read: { least: 1_300, letter: 38, most: 4_200 },
  answer: ANSWER_MS,
  // An answer sent at the last moment still has time to arrive
  grace: 300,
  // A short pause after the last answer, so that the reveal does not come as a surprise
  allAnswered: 600,
  // The reveal lasts as long as its steps (shared/trivia.ts). The tests play it faster.
  revealPace: 1,
};

export const readingMs = (text: string) => Math.min(TIMING.read.most, TIMING.read.least + text.length * TIMING.read.letter);
