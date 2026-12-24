// Trivia quiz: the topics, the kinds of questions and the allowed setting values used by both the
// server and the user interface. The names and pictures of the topics are in the frontend. The questions and their
// answers are only on the server.

import { BREATH_MS, said, saidOne } from './speech';
import { TEN_COUNTS } from './ten';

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

// The two games of the show: pots = the one with the topics and their pots, ten = Ten Bowls (ten.ts)
export const TRIVIA_GAMES = ['pots', 'ten'] as const;
export type TriviaGame = (typeof TRIVIA_GAMES)[number];

// How many questions there really are: with the pots everyone picks a topic equally often
export const questionsIn = (game: TriviaGame, count: number, players: number) => (game === 'ten' ? count : roundsFor(count, Math.max(1, players)));

export interface TriviaSettings {
  game: TriviaGame;
  // The number of questions
  count: number;
  // The host reads the explanation of the answer aloud. The show waits for it.
  explain: boolean;
}

// The lengths that can be chosen: short, normal and long. The server accepts only these, and the settings view shows
// the same options.
export const TRIVIA_COUNTS = [10, 15, 20];
export const countsOf = (game: TriviaGame) => (game === 'ten' ? TEN_COUNTS : TRIVIA_COUNTS);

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

// What a pot grows by when another topic is chosen
export const POT_STEP = 20;

// The chips that a player adds to the pots. Earned ones are dropped where everyone sees: the first one belongs to the
// starter, the others to the fastest right answer and, after every lap, to the player in the last place.
export const CHIPS = { start: 40, fastest: 20, last: 60 } as const;
export type ChipReason = keyof typeof CHIPS;
// Everyone has these for the whole game, and hides them in the pots one at a time
export const SECRET_CHIPS: readonly number[] = [20, 40, 60];
// Three or five completely right answers in a row give a boost, which the player may add to the pot of a topic that
// they choose themselves
export const BOOSTS: Readonly<Record<number, number>> = { 3: 60, 5: 100 };

// What the host remembers of the earlier games of the players in the room. The names and the numbers are only in the text.
export type RivalStory =
  // streak = wins in a row over the other player, even = as many wins for both, revenge = a win after many defeats in a row
  | { kind: 'streak' | 'even' | 'revenge'; winnerId: number; loserId: number; count: number }
  // The latest game was decided by a few points
  | { kind: 'close'; winnerId: number; loserId: number; points: number };
export type Story =
  | RivalStory
  // The first show of one player
  | { kind: 'new'; userId: number };
export const storyLine = (story: Story): 'story-new' | 'story-rivals' => (story.kind === 'new' ? 'story-new' : 'story-rivals');

// The course of a reveal in milliseconds from its start. The server waits this long before it goes on, and the studio in
// the browser shows each part at its time, so the two always agree. Every part lasts at least as long as its line.
export interface RevealSteps {
  // The right answer appears. Before it come the drums, and the guesses drop on the measuring stick.
  answer: number;
  // The explanation of the answer comes on the page, and stays there to the end
  fact: number;
  // The host starts to read the explanation aloud
  explain: number | null;
  // The view turns from the big screen to the players
  players: number;
  // Someone gets a boost from a streak
  boost: number | null;
  // The pot is opened: first a moment of suspense, then its secret chips one by one, and then who gets it
  pot: number | null;
  prize: number | null;
  // The leaderboard. Not for a player alone, and not after the last question, because the result of the game comes then.
  standings: number | null;
  end: number;
}

// won = the chooser got it, stolen = the others shared it, kept = nobody knew and it stays in the ball,
// lost = a player alone did not get it, so the bowl eats it
export type PotOutcome = 'won' | 'stolen' | 'kept' | 'lost';

// The pot hangs in the air, the host finds out that there are secret chips in it, and each of them is opened
export const potSuspenseMs = (alone: boolean) => (alone ? 1_200 : 1_600);
export const SECRETS_FOUND_MS = said('secret-open');
export const SECRET_CHIP_MS = 1_500;
// The host says what the answer was a moment after it has appeared
export const VERDICT_MS = 600;
const VERDICTS = ['right-1', 'right-2', 'right-3', 'partly', 'near', 'exact', 'wrong-1', 'wrong-2', 'time-up', 'nobody-knew', 'everybody-knew'] as const;

// How long a text of this many letters takes to read
const readingOf = (letters: number) => (letters > 0 ? 1_500 + letters * 50 : 0);

// fact = the letters of the explanation, explainMs = how long the host reads it aloud (0 = not at all)
export function revealSteps({ kind, alone, last, potSize, outcome, secrets, boosts, fact: letters = 0, explainMs = 0 }: {
  kind: QuestionKind; alone: boolean; last: boolean; potSize: number; outcome: PotOutcome; secrets: number; boosts: number; fact?: number; explainMs?: number;
}): RevealSteps {
  const answer = (alone ? 1_400 : 1_900) + (kind === 'number' ? 1_600 : 0);
  const fact = answer + 800;
  // A list of things takes longer to read than one answer
  const reading = (alone ? 2_800 : 3_400) + (kind === 'order' || kind === 'pick' ? 1_200 : 0);
  const verdictOver = answer + VERDICT_MS + saidOne(...VERDICTS);
  const explain = explainMs > 0 ? verdictOver : null;
  const toldAll = verdictOver + (explainMs > 0 ? explainMs + BREATH_MS : 0);
  const seen = Math.max(answer + reading + (alone ? 1_200 : 1_800), toldAll);
  // An empty pot is not worth a show
  const played = potSize > 0 || secrets > 0;
  const prizeLines = outcome === 'won' ? saidOne('pot-mine', 'pot-theirs') : outcome === 'stolen' ? saidOne('pot-i-steal', 'pot-stolen') : said(potLine(outcome, last));
  const lengths = {
    boost: boosts > 0 ? saidOne('streak-3', 'streak-5', 'streak-other') + 400 : 0,
    pot: played ? potSuspenseMs(alone) + (secrets > 0 ? SECRETS_FOUND_MS + secrets * SECRET_CHIP_MS : 0) : 0,
    prize: played ? Math.max(alone ? 3_000 : 3_600, prizeLines + 500) : 0,
    standings: alone || last ? 0 : 4_800,
  };
  // The explanation is read while the show goes on. If the show is too short for it, the answer stays longer.
  const shown = seen + Object.values(lengths).reduce((sum, ms) => sum + ms, 0) - fact;
  const extra = Math.max(0, readingOf(letters) - shown);
  let time = seen + extra;
  const next = (ms: number) => {
    if (ms === 0) return null;
    const start = time;
    time += ms;
    return start;
  };
  const [boost, pot, prize, standings] = [next(lengths.boost), next(lengths.pot), next(lengths.prize), next(lengths.standings)];
  return { answer, fact, explain, players: (explain === null ? answer + reading : toldAll) + extra, boost, pot, prize, standings, end: time };
}

// What the host says when nobody gets the pot
export const potLine = (outcome: PotOutcome, last: boolean) => (outcome === 'kept' && !last ? 'pot-kept' : 'pot-kept-last');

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

// What a player can say about a question that has something wrong in it
export const REPORT_REASONS = { answer: 'Wrong answer', unclear: 'Unclear question', typo: 'Spelling mistake' };
export type ReportReason = keyof typeof REPORT_REASONS;

// What the players can throw at each other, and at the host, between the questions
export const THROWABLES = ['tomato', 'rose', 'confetti'] as const;
export type Throwable = (typeof THROWABLES)[number];
export const HOST_ID = 0;
