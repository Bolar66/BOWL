import type { AnswerValue, Stick } from '../../../../shared/trivia';
import type { TriviaQuestion } from './questions';
import { secureRandom, shuffle, type Random } from './random';

// Trivia quiz: what is different in each kind of question, as pure functions: the options, the correct answer,
// checking an answer that came from a browser, and the points. Adding a kind means adding a case to each switch; the
// compiler tells which one is missing.

export interface GivenAnswer {
  value: AnswerValue;
  elapsedMs: number;
}

export interface Result {
  points: number;
  // The part of the points of a number guess that came from being the closest or exactly right
  bonus: number;
  // Completely right
  correct: boolean;
  closest: boolean;
}

// ---------- The options and the correct answer ----------
export function optionsOf(q: TriviaQuestion, random: Random = secureRandom): string[] | null {
  switch (q.kind) {
    case 'choice':
    case 'clues':
      return shuffle([q.answer, ...q.wrong], random);
    case 'pick':
      return shuffle([...q.right, ...q.wrong], random);
    case 'order': {
      const names = q.items.map(i => i.name);
      const mixed = shuffle(names, random);
      // Never ready from the start
      return mixed.every((name, i) => name === names[i]) ? mixed.reverse() : mixed;
    }
    case 'number':
    case 'trueFalse':
      return null;
  }
}

// The correct answer in the same form as the players' answers
export function solutionOf(q: TriviaQuestion, options: readonly string[] | null): AnswerValue {
  switch (q.kind) {
    case 'choice':
    case 'clues':
      return options!.indexOf(q.answer);
    case 'pick':
      return options!.flatMap((name, i) => (q.right.includes(name) ? [i] : []));
    case 'order':
      return q.items.map(i => options!.indexOf(i.name));
    case 'number':
    case 'trueFalse':
      return q.answer;
  }
}

// ---------- Checking an answer ----------
// The guess moved to the nearest line of the stick, or null if it is not a number on the stick at all
export function snapToStick(value: unknown, { min, max, step }: Stick): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return null;
  return Number(Math.min(max, min + Math.round((value - min) / step) * step).toFixed(6));
}

// Returns null when the value cannot be an answer to this question
export function checkValue(q: TriviaQuestion, options: readonly string[] | null, value: unknown): AnswerValue | null {
  const isOption = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < options!.length;
  const areDifferentOptions = (v: unknown): v is number[] => Array.isArray(v) && v.every(isOption) && new Set(v).size === v.length;
  switch (q.kind) {
    case 'choice':
    case 'clues':
      return isOption(value) ? value : null;
    case 'pick':
      return areDifferentOptions(value) && value.length > 0 ? value : null;
    case 'order':
      return areDifferentOptions(value) && value.length === options!.length ? value : null;
    case 'number':
      return snapToStick(value, q.stick);
    case 'trueFalse':
      return typeof value === 'boolean' ? value : null;
  }
}

// ---------- Points ----------
// A completely right answer gives 100 points and up to 50 more for speed
export const FULL_POINTS = 100;
export const MAX_SPEED_BONUS = 50;
const CLOSEST_BONUS = 50;
// Half of the claims are guessed right anyway, so they give half of the points
const TRUE_FALSE_SHARE = 0.5;
// A right answer after one, two or three clues
const CLUE_POINTS = [150, 100, 60];
// What each pair in the wrong order costs
const WRONG_PAIR_COST = 40;
// A guess gets points when it is off by less than this share of the stick
const TOLERANCE = 0.25;
// An answer sent just before a new clue still counts for the clue that the player saw
const CLUE_GRACE_MS = 300;

// Decimals are not exact in a computer (0.1 + 0.2), so distances this close are the same
const EPSILON = 1e-9;

const none: Result = { points: 0, bonus: 0, correct: false, closest: false };
const partly = (points: number): Result => ({ ...none, points: Math.max(0, Math.round(points)) });

function full(elapsedMs: number, timeMs: number, share = 1): Result {
  const speed = Math.max(0, Math.min(1, 1 - elapsedMs / timeMs));
  return { ...none, points: Math.round((FULL_POINTS + MAX_SPEED_BONUS * speed) * share), correct: true };
}

function scoreClues(elapsedMs: number, timeMs: number): Result {
  const clue = Math.floor(Math.max(0, elapsedMs - CLUE_GRACE_MS) / (timeMs / CLUE_POINTS.length));
  return { ...none, points: CLUE_POINTS[Math.min(clue, CLUE_POINTS.length - 1)]!, correct: true };
}

// One pair in the wrong order gives 60 points and two give 20
function scoreOrder(value: number[], solution: number[], elapsedMs: number, timeMs: number): Result {
  const places = value.map(option => solution.indexOf(option));
  let wrongPairs = 0;
  for (let i = 0; i < places.length; i++) for (let j = i + 1; j < places.length; j++) if (places[i]! > places[j]!) wrongPairs += 1;
  return wrongPairs === 0 ? full(elapsedMs, timeMs) : partly(FULL_POINTS - wrongPairs * WRONG_PAIR_COST);
}

// The right ones share the 100 points, and a wrong one takes away as much as a right one gives
function scorePick(value: number[], solution: number[], elapsedMs: number, timeMs: number): Result {
  const right = value.filter(v => solution.includes(v)).length;
  const wrong = value.length - right;
  if (wrong === 0 && right === solution.length) return full(elapsedMs, timeMs);
  return partly((FULL_POINTS * (right - wrong)) / solution.length);
}

// Every guess gets points for how close it is, and the closest one gets a bonus. For a player alone the only guess
// would always be the closest, so then the bonus needs an exact guess.
function scoreGuesses(answer: number, stick: Stick, answers: ReadonlyMap<number, GivenAnswer>, alone: boolean): Map<number, Result> {
  const off = (g: GivenAnswer) => Math.abs((g.value as number) - answer);
  const best = Math.min(...[...answers.values()].map(off));
  return new Map([...answers].map(([userId, guess]) => {
    const correct = off(guess) < EPSILON;
    const closest = !alone && off(guess) <= best + EPSILON;
    const bonus = closest || correct ? CLOSEST_BONUS : 0;
    const accuracy = Math.max(0, 1 - off(guess) / ((stick.max - stick.min) * TOLERANCE));
    return [userId, { points: Math.round(FULL_POINTS * accuracy) + bonus, bonus, correct, closest }];
  }));
}

// The results of everyone who answered. The answers have been through checkValue, so each is of the right form.
export function scoreAnswers(
  q: TriviaQuestion,
  options: readonly string[] | null,
  answers: ReadonlyMap<number, GivenAnswer>,
  { timeMs, alone }: { timeMs: number; alone: boolean },
): Map<number, Result> {
  if (q.kind === 'number') return scoreGuesses(q.answer, q.stick, answers, alone);
  const solution = solutionOf(q, options);
  const score = ({ value, elapsedMs }: GivenAnswer): Result => {
    switch (q.kind) {
      case 'choice': return value === solution ? full(elapsedMs, timeMs) : none;
      case 'trueFalse': return value === solution ? full(elapsedMs, timeMs, TRUE_FALSE_SHARE) : none;
      case 'clues': return value === solution ? scoreClues(elapsedMs, timeMs) : none;
      case 'order': return scoreOrder(value as number[], solution as number[], elapsedMs, timeMs);
      case 'pick': return scorePick(value as number[], solution as number[], elapsedMs, timeMs);
    }
  };
  return new Map([...answers].map(([userId, answer]) => [userId, score(answer)]));
}
