import { describe, expect, it } from 'vitest';
import type { AnswerValue } from '../../../shared/trivia';
import { checkValue, optionsOf, scoreAnswers, snapToStick, solutionOf } from '../../src/games/trivia/kinds';
import type { TriviaQuestion } from '../../src/games/trivia/questions';

const base = { id: 'x', topic: 'world' as const, text: 'Kysymys?', sources: ['https://example.com'] };
const wrong: [string, string, string] = ['b', 'c', 'd'];
const CHOICE: TriviaQuestion = { ...base, kind: 'choice', answer: 'a', wrong };
const CLUES: TriviaQuestion = { ...base, kind: 'clues', answer: 'a', wrong, clues: ['1', '2', '3'] };
const NUMBER: TriviaQuestion = { ...base, kind: 'number', answer: 1992, stick: { min: 1970, max: 2010, step: 1, year: true } };
const ORDER: TriviaQuestion = {
  ...base, kind: 'order', ends: ['vanhin', 'uusin'], format: { year: true },
  items: [{ name: 'a', value: 1 }, { name: 'b', value: 2 }, { name: 'c', value: 3 }, { name: 'd', value: 4 }],
};
const PICK: TriviaQuestion = { ...base, kind: 'pick', right: ['a', 'b', 'c'], wrong: ['d', 'e', 'f'] };
const CLAIM: TriviaQuestion = { ...base, kind: 'trueFalse', answer: false };
const EVERY_KIND = [CHOICE, CLUES, NUMBER, ORDER, PICK, CLAIM];

const FOUR = ['a', 'b', 'c', 'd'];
const SIX = ['a', 'b', 'c', 'd', 'e', 'f'];
const optionsFor = (q: TriviaQuestion) => (q.kind === 'pick' ? SIX : q.kind === 'number' || q.kind === 'trueFalse' ? null : FOUR);

// The result of one player who answered at the given moment of a 30-second question
function score(q: TriviaQuestion, value: AnswerValue, elapsedMs = 30_000) {
  return scoreAnswers(q, optionsFor(q), new Map([[1, { value, elapsedMs }]]), { timeMs: 30_000, alone: true }).get(1)!;
}

describe('the correct answer', () => {
  it('is accepted and completely right in every kind of question, whatever the order of the options', () => {
    for (const q of EVERY_KIND) {
      for (let i = 0; i < 30; i++) {
        const options = optionsOf(q);
        const solution = solutionOf(q, options);
        expect(checkValue(q, options, solution)).toEqual(solution);
        const result = scoreAnswers(q, options, new Map([[1, { value: solution, elapsedMs: 0 }]]), { timeMs: 30_000, alone: true }).get(1)!;
        expect(result).toMatchObject({ correct: true, points: q.kind === 'trueFalse' ? 75 : 150 });
      }
    }
  });

  it('the things to put in order are never in order from the start', () => {
    for (let i = 0; i < 300; i++) expect(optionsOf(ORDER)).not.toEqual(FOUR);
  });
});

describe('checking an answer', () => {
  it.each<[string, TriviaQuestion, unknown[]]>([
    ['choice', CHOICE, [-1, 4, 1.5, '0', true, [0], null]],
    ['clues', CLUES, [-1, 4, false]],
    ['number', NUMBER, [1969, 2011, NaN, Infinity, '1992', [1992], null, true]],
    ['order', ORDER, [[0, 1, 2], [0, 1, 2, 2], [0, 1, 2, 4], [0, 1, 2, 3, 3], [], 0, null]],
    ['pick', PICK, [[], [0, 0], [6], [-1], ['0'], 2]],
    ['trueFalse', CLAIM, [0, 1, 'true', null, []]],
  ])('%s: an impossible answer is rejected', (_kind, q, values) => {
    for (const value of values) expect(checkValue(q, optionsFor(q), value)).toBeNull();
  });

  it('a guess moves to the nearest line of the stick', () => {
    const stick = { min: 0, max: 50, step: 0.5 };
    expect(snapToStick(12.3, stick)).toBe(12.5);
    expect(snapToStick(50, stick)).toBe(50);
    expect(snapToStick(0.30000000000000004, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
    expect(snapToStick(10, { min: 0, max: 10, step: 3 })).toBe(9);
  });
});

describe('points', () => {
  it('multiple choice: 100 and up to 50 more for speed', () => {
    expect(score(CHOICE, 0, 0).points).toBe(150);
    expect(score(CHOICE, 0, 15_000).points).toBe(125);
    expect(score(CHOICE, 0, 30_300).points).toBe(100);
    expect(score(CHOICE, 1, 0)).toMatchObject({ points: 0, correct: false });
  });

  it('true or false: half of a multiple choice', () => {
    expect(score(CLAIM, false, 0).points).toBe(75);
    expect(score(CLAIM, false).points).toBe(50);
    expect(score(CLAIM, true, 0).points).toBe(0);
  });

  it('clues: the fewer clues, the more points', () => {
    expect([0, 9_000, 11_000, 19_000, 21_000, 30_300].map(ms => score(CLUES, 0, ms).points)).toEqual([150, 150, 100, 100, 60, 60]);
    // The answer was on its way when the next clue appeared
    expect(score(CLUES, 0, 10_200).points).toBe(150);
    expect(score(CLUES, 2, 0).points).toBe(0);
  });

  it('order: almost right gives a part, and guessing gives little', () => {
    expect(score(ORDER, [0, 1, 2, 3])).toMatchObject({ points: 100, correct: true });
    expect(score(ORDER, [0, 1, 3, 2])).toMatchObject({ points: 60, correct: false });
    expect(score(ORDER, [1, 0, 3, 2]).points).toBe(20);
    expect(score(ORDER, [3, 2, 1, 0]).points).toBe(0);
  });

  it('order: only the order matters, not how the options were listed', () => {
    const answer = new Map([[1, { value: [2, 0, 3, 1], elapsedMs: 30_000 }]]);
    expect(scoreAnswers(ORDER, ['b', 'd', 'a', 'c'], answer, { timeMs: 30_000, alone: true }).get(1)).toMatchObject({ correct: true });
  });

  it('pick: a wrong one costs as much as a right one gives, but never below zero', () => {
    expect(score(PICK, [2, 0, 1])).toMatchObject({ points: 100, correct: true });
    expect(score(PICK, [0, 1])).toMatchObject({ points: 67, correct: false });
    expect(score(PICK, [0, 1, 3]).points).toBe(33);
    expect(score(PICK, [3, 4]).points).toBe(0);
    // Picking everything is no use
    expect(score(PICK, [0, 1, 2, 3, 4, 5]).points).toBe(0);
  });
});

describe('points of a number guess', () => {
  const guesses = (values: Record<number, number>, alone = false, q = NUMBER) => scoreAnswers(
    q, null, new Map(Object.entries(values).map(([id, value]) => [Number(id), { value, elapsedMs: 1 }])), { timeMs: 20_000, alone },
  );

  it('gives points for closeness and a bonus to the closest', () => {
    const r = guesses({ 1: 1994, 2: 1989, 3: 1984 });
    expect(r.get(1)).toEqual({ points: 130, bonus: 50, correct: false, closest: true });
    expect(r.get(2)).toMatchObject({ points: 70, bonus: 0, closest: false });
    expect(r.get(3)).toMatchObject({ points: 20, bonus: 0 });
  });

  it('gives the bonus to everyone who is equally close', () => {
    const r = guesses({ 1: 1990, 2: 1994, 3: 1970 });
    expect([1, 2, 3].map(id => r.get(id)!.points)).toEqual([130, 130, 0]);
  });

  it('gives the bonus to the closest even when everyone is far away', () => {
    const r = guesses({ 1: 1971, 2: 1970 });
    expect([1, 2].map(id => r.get(id)!.points)).toEqual([50, 0]);
  });

  it('needs an exact guess for the bonus when playing alone', () => {
    expect(guesses({ 1: 1993 }, true).get(1)).toEqual({ points: 90, bonus: 0, correct: false, closest: false });
    expect(guesses({ 1: 1992 }, true).get(1)).toMatchObject({ points: 150, correct: true });
  });

  it('treats equal decimals as equal', () => {
    const r = guesses({ 1: 0.1, 2: 0.3 }, false, { ...base, kind: 'number', answer: 0.2, stick: { min: 0, max: 1, step: 0.1 } });
    expect(r.get(1)!.closest && r.get(2)!.closest).toBe(true);
  });

  it('nobody answered: no results', () => {
    expect(guesses({}).size).toBe(0);
  });
});
