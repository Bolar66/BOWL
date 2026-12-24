import { helpLines, nameOfText, said, saidOne } from '../../../../shared/speech';
import type { OpeningKind, QuestionKind } from '../../../../shared/trivia';
import { FACT_MS, QUESTION_MS } from './questions/speech';

// How long the players have for each kind of question. The clues share their time evenly.
const ANSWER_MS: Record<QuestionKind, number> = {
  choice: 20_000, number: 25_000, order: 40_000, pick: 35_000, clues: 30_000, trueFalse: 14_000,
};

// The picture of the result of the contest, and the line about the player who starts
const STARTER_MS = saidOne('start-me', 'start-other') + 1_000;

// The lengths of the steps of a trivia game in milliseconds. In a module of its own, so that the tests can play a
// whole game in seconds. A step where the host speaks lasts as long as the lines (shared/speech.ts) and what the players
// see around them, so a new recording changes these by itself.
export const TIMING = {
  // The show opens: the players rise on the stage and the host says welcome. The host is quicker the next time in the
  // same room, and with a player alone.
  start: 4_300 + said('welcome') + 1_200,
  again: 3_000 + said('welcome-back') + 1_000,
  soloStart: 2_100 + said('solo-start') + 900,
  // A story of the earlier games comes along if the database answers before the host has said welcome
  story: 2_500,
  // The host tells about the opening contest first
  openingIntro: { guess: said('opener', 'open-guess') + 300, buzzer: said('opener', 'open-buzz') + 300, luck: 0 } as Record<OpeningKind, number>,
  // The contest itself: looking into the bowl, guessing the balls, the wait before the green light (drawn between the
  // two), pressing the button, and the draw
  look: 3_600,
  guess: 15_000,
  green: [2_200, 4_800] as [number, number],
  press: 3_000,
  luck: said('opener', 'open-luck') + 500 + 2_600,
  // The result of the contest and the order of the turns. The balls are counted aloud first.
  order: {
    guess: said('open-answer') + 7_000 + STARTER_MS,
    buzzer: 300 + said('buzz-early') + STARTER_MS,
    luck: 2_000 + STARTER_MS,
  } as Record<OpeningKind, number>,
  // In the first game of a room the host tells about the pots before the first chip, and about the secret chips when
  // they can be used for the first time. The balls fly out before the first explanation.
  rules: 1_400 + said('rules-1', 'rules-2'),
  secretRules: said('chips-first') + 300,
  // Dropping chips in the pots: a player who has earned one needs more time than one who only may hide a secret one. When
  // the last earned chip is in its pot, the others still get a moment for theirs.
  earnedChips: 15_000,
  secretChips: 10_000,
  lastSecrets: 5_000,
  // Choosing the topic and weighing the pots; after this the bowl draws one
  topic: 20_000,
  // The chosen ball flies to the big screen, which shows the topic and its pot. The host says a word about the choice, or
  // more when somebody raised the pot or the time ran out.
  picked: saidOne('pick-safe', 'pick-safe-2', 'pick-mid', 'pick-mid-2', 'pick-mid-3', 'pick-big', 'pick-big-2', 'pick-big-3') + 100,
  raised: saidOne('boost-me', 'boost-other', 'too-slow') + 900,
  // The question is on the big screen and the host reads it before the clock starts, so that nobody has to hurry. A
  // question without a recording gets its time from its length.
  read: { before: 700, letter: 60, after: 400 },
  answer: ANSWER_MS,
  // Ten Bowls: the first turn of a table and the others, and how long each move is looked at after the bowl has been lifted
  ten: { first: 25_000, turn: 20_000, after: { right: 1_300, wrong: 2_300, stop: 1_300, slow: 1_300 } },
  // An answer sent at the last moment still has time to arrive
  grace: 300,
  // A short pause after the last answer, so that the reveal does not come as a surprise
  allAnswered: 1_200,
  // The tests read the questions and play the reveals (shared/trivia.ts) faster
  readingPace: 1,
  revealPace: 1,
};

// From the moment the question appears to the moment it can be answered. The host tells what to do after reading it.
export function readingMs(text: string, kind?: QuestionKind, first = false, alone = false): number {
  const { before, letter, after } = TIMING.read;
  const reading = QUESTION_MS[nameOfText(text)] ?? text.length * letter;
  return (before + reading + after + (kind ? said(...helpLines(kind, first, alone)) : 0)) * TIMING.readingPace;
}

// How long the host reads the explanation of an answer aloud. Without a recording it is only on the card.
export const explanationMs = (fact: string | undefined) => (fact ? FACT_MS[nameOfText(fact)] ?? 0 : 0);
