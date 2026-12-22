import { describe, expect, it } from 'vitest';
import { QUESTIONS, type TriviaQuestion } from '../../src/games/trivia/questions';
import { snapToStick } from '../../src/games/trivia/kinds';
import { TOPICS, type QuestionKind } from '../../../shared/trivia';

const ALL = TOPICS.flatMap(t => QUESTIONS[t]);
const ofKind = <K extends QuestionKind>(...kinds: K[]) =>
  ALL.filter((q): q is Extract<TriviaQuestion, { kind: K }> => (kinds as QuestionKind[]).includes(q.kind));

// Collects every bad question at once, so that a long list of new questions can be fixed in one go
const failing = <Q extends { id: string }>(questions: Q[], isBad: (q: Q) => boolean) => questions.filter(isBad).map(q => q.id);
const areDifferent = (texts: string[]) => new Set(texts.map(t => t.toLowerCase())).size === texts.length;
const fit = (texts: string[], length: number) => texts.every(t => t.trim() === t && t.length > 0 && t.length <= length);

describe('the questions of the trivia quiz', () => {
  it('there are questions of every kind, and every topic has choices and number guesses', () => {
    expect(new Set(ALL.map(q => q.kind)).size).toBe(6);
    for (const topic of TOPICS) expect(QUESTIONS[topic].map(q => q.kind)).toEqual(expect.arrayContaining(['choice', 'number']));
  });

  it('ids are unique and fit in the database', () => {
    expect(new Set(ALL.map(q => q.id)).size).toBe(ALL.length);
    expect(failing(ALL, q => q.id.length > 60 || !/^[a-z]+\/[a-z0-9-]+$/.test(q.id))).toEqual([]);
  });

  it('no question is there twice', () => {
    // Questions with clues may ask the same ("Which country?"), so for them the answer makes the difference
    expect(areDifferent(ALL.map(q => (q.kind === 'clues' ? `${q.text} ${q.answer}` : q.text)))).toBe(true);
  });

  it('the text fits on a phone and ends like a sentence', () => {
    expect(failing(ALL, q => !fit([q.text], 110))).toEqual([]);
    expect(failing(ofKind('choice', 'number', 'clues'), q => !q.text.endsWith('?'))).toEqual([]);
    expect(failing(ofKind('order', 'pick'), q => !/[?.]$/.test(q.text))).toEqual([]);
    expect(failing(ofKind('trueFalse'), q => !q.text.endsWith('.'))).toEqual([]);
  });

  it('every question has a source on the web', () => {
    const isWebPage = (s: string) => URL.canParse(s) && new URL(s).protocol === 'https:';
    expect(failing(ALL, q => q.sources.length === 0 || !q.sources.every(isWebPage))).toEqual([]);
  });

  it('every answer is explained in a sentence or two', () => {
    expect(failing(ALL, q => !q.fact || q.fact.length < 40 || !fit([q.fact], 170) || !/^[“\p{Lu}].*[.!?]”?$/u.test(q.fact))).toEqual([]);
    expect(areDifferent(ALL.map(q => q.fact!))).toBe(true);
  });

  it('a choice has four different options that fit in the buttons', () => {
    const options = (q: { answer: string; wrong: string[] }) => [q.answer, ...q.wrong];
    expect(failing(ofKind('choice', 'clues'), q => options(q).length !== 4 || !areDifferent(options(q)) || !fit(options(q), 34))).toEqual([]);
  });

  it('there are three clues, and none of them says the answer', () => {
    expect(failing(ofKind('clues'), q => q.clues.length !== 3 || !fit(q.clues, 90)
      || q.clues.some(c => c.toLowerCase().includes(q.answer.toLowerCase())))).toEqual([]);
  });

  it('there are six things to pick from, and two or three of them are right', () => {
    expect(failing(ofKind('pick'), q => q.right.length < 2 || q.right.length > 3 || q.right.length + q.wrong.length !== 6
      || !areDifferent([...q.right, ...q.wrong]) || !fit([...q.right, ...q.wrong], 24))).toEqual([]);
  });

  it('there are four things to put in order, and the numbers prove the order', () => {
    const isSorted = (v: number[]) => v.every((n, i) => i === 0 || n > v[i - 1]!) || v.every((n, i) => i === 0 || n < v[i - 1]!);
    expect(failing(ofKind('order'), q => q.items.length !== 4 || !isSorted(q.items.map(i => i.value))
      || !areDifferent(q.items.map(i => i.name)) || !fit(q.items.map(i => i.name), 30))).toEqual([]);
  });

  it('the answer of a number question can be guessed exactly, and is not at the end of the stick', () => {
    const place = (q: { answer: number; stick: { min: number; max: number } }) => (q.answer - q.stick.min) / (q.stick.max - q.stick.min);
    expect(failing(ofKind('number'), q => snapToStick(q.answer, q.stick) !== q.answer)).toEqual([]);
    expect(failing(ofKind('number'), q => place(q) < 0.05 || place(q) > 0.95)).toEqual([]);
  });
});
