// Flag quiz: the levels, extras and allowed setting values used by both the server and the user interface.
// The texts of the user interface (names and descriptions) are in the frontend, and the questions are drawn
// on the server.

export type QuizLevel = 'tourist' | 'backpacker' | 'globetrotter' | 'lottery';
// Difficulties and question types: flagChoice = pick the flag, reveal = a pixelated flag sharpens, piece =
// tiles open up, mirror = mirror image, trueFalse = is this the right flag, neighbours = which countries are next to it
export type Extra = 'flagChoice' | 'reveal' | 'piece' | 'mirror' | 'trueFalse' | 'neighbours';

export const QUIZ_LEVELS: QuizLevel[] = ['tourist', 'backpacker', 'globetrotter', 'lottery'];
export const EXTRAS: Extra[] = ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse', 'neighbours'];

export const isQuizLevel = (value: unknown): value is QuizLevel => QUIZ_LEVELS.includes(value as QuizLevel);

// Which extras can be chosen at a level (the hardest level has no multiple choice)
export const LEVEL_EXTRAS: Record<QuizLevel, Extra[]> = {
  tourist: ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse', 'neighbours'],
  backpacker: ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse', 'neighbours'],
  globetrotter: ['reveal', 'piece', 'mirror'],
  lottery: ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse', 'neighbours'],
};

export interface QuizSettings {
  level: QuizLevel;
  count: number;
  hints: number;
  extras: Extra[];
  choiceSeconds: number;
  writeSeconds: number;
}

// The values that can be chosen: the server accepts only these, and the settings view shows the same options
export const COUNT_OPTIONS = [10, 15, 20];
export const HINT_OPTIONS = [0, 1, 3, 5];
export const CHOICE_SECONDS = [5, 10, 15];
export const WRITE_SECONDS = [10, 20, 30];

export const MAX_PLAYERS = 8;
