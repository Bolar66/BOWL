// Trivia quiz: the topics, the kinds of questions and the allowed setting values used by both the
// server and the user interface. The names and pictures of the topics are in the frontend. The questions and their
// answers are only on the server.

export const TOPICS = ['finland', 'world', 'history', 'science', 'culture', 'sport', 'food'] as const;
export type Topic = (typeof TOPICS)[number];

// choice = one of four options, number = a guess on a measuring stick, order = four things in the right order,
// pick = the right ones out of six, clues = one of four options with clues that appear one by one,
// trueFalse = a claim
export type QuestionKind = 'choice' | 'number' | 'order' | 'pick' | 'clues' | 'trueFalse';

// An answer by the kind of the question:
//   choice, clues   the number of the option
//   number          the guessed number
//   order           the numbers of the options in the player's order
//   pick            the numbers of the picked options
//   trueFalse       true or false
export type AnswerValue = number | number[] | boolean;

export interface TriviaSettings {
  count: number;
}

// The lengths that can be chosen: short, normal and long. The server accepts only these, and the settings view shows
// the same options.
export const TRIVIA_COUNTS = [10, 15, 20];

// Everyone chooses the topic equally often, so the length goes up to the next full lap: with four players the three
// lengths are 12, 16 and 20 questions
export const roundsFor = (count: number, players: number) => Math.ceil(count / players) * players;

// Six fit in the studio so that everyone is seen clearly
export const TRIVIA_MAX_PLAYERS = 6;

// Who chooses the first topic is decided before the first question, in a different way from game to game:
// guess = how many balls are in the bowl, buzzer = the fastest press after the light turns green, luck = a draw
export const OPENINGS = ['guess', 'buzzer', 'luck'] as const;
export type OpeningKind = (typeof OPENINGS)[number];
// The measuring stick for guessing the balls
export const BALL_STICK = { min: 0, max: 40 };

// The chips that a player adds to the pots. Earned ones are dropped where everyone sees: the first one belongs to the
// starter, the others to the fastest right answer and, after every lap, to the player in the last place.
export const CHIPS = { start: 40, fastest: 20, last: 60 } as const;
export type ChipReason = keyof typeof CHIPS;
// Everyone has these for the whole game, and hides them in the pots one at a time
export const SECRET_CHIPS: readonly number[] = [20, 40, 60];
// Three or five completely right answers in a row give a boost, which the player may add to the pot of a topic that
// they choose themselves
export const BOOSTS: Readonly<Record<number, number>> = { 3: 60, 5: 100 };

// The course of a reveal in milliseconds from its start. The server waits this long before it goes on, and the studio in
// the browser shows each part at its time, so the two always agree.
export interface RevealSteps {
  // The right answer appears. Before it come the drums, and the guesses drop on the measuring stick.
  answer: number;
  // Someone gets a boost from a streak
  boost: number | null;
  // The pot is opened: first a moment of suspense, then its secret chips one by one, and then who gets it
  pot: number | null;
  prize: number | null;
  // The leaderboard. Not for a player alone, and not after the last question, because the result of the game comes then.
  standings: number | null;
  end: number;
}

// The pot hangs in the air, the host finds out that there are secret chips in it, and each of them is opened
export const POT_SUSPENSE_MS = 1_100;
export const SECRETS_FOUND_MS = 900;
export const SECRET_CHIP_MS = 1_000;

export function revealSteps({ kind, alone, last, potSize, secrets, boosts }: {
  kind: QuestionKind; alone: boolean; last: boolean; potSize: number; secrets: number; boosts: number;
}): RevealSteps {
  const answer = (alone ? 900 : 1_500) + (kind === 'number' ? 1_300 : 0);
  let time = answer + (alone ? 2_600 : 3_000);
  const next = (wanted: boolean, ms: number) => {
    if (!wanted) return null;
    const start = time;
    time += ms;
    return start;
  };
  const boost = next(boosts > 0, 2_400);
  // An empty pot is not worth a show
  const played = potSize > 0 || secrets > 0;
  const pot = next(played, (alone ? 700 : POT_SUSPENSE_MS) + (secrets > 0 ? SECRETS_FOUND_MS + secrets * SECRET_CHIP_MS : 0));
  const prize = next(played, alone ? 1_900 : 2_500);
  const standings = next(!alone && !last, 2_700);
  return { answer, boost, pot, prize, standings, end: time };
}

// How a number is written
export interface NumberFormat {
  // Shown after the number, e.g. "m" or "km"
  unit?: string;
  // A year is written without a comma between the thousands: 1992, not 1,992
  year?: boolean;
}

// The measuring stick of a number question: a guess is dragged on it, and all guesses are revealed on it
export interface Stick extends NumberFormat {
  min: number;
  max: number;
  step: number;
}
