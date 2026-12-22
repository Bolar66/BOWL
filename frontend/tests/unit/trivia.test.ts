import { describe, expect, it } from 'vitest';
import { LINE_MS, voiceOf } from '../../../shared/speech';
import { LINES } from '../../src/studio/lines';
import { revealSteps } from '../../../shared/trivia';
import { answerText, sourceName } from '../../src/components/trivia/answerText';
import { triviaResult } from '../../src/components/trivia/triviaResult';
import type { TriviaStanding } from '../../src/components/trivia/types';
import { isRoomPath } from '../../src/constants/roomPath';
import { formatNumber, listNames, ordinal } from '../../src/constants/trivia';

const ME = 1;
const standings = (...list: [number, string, number, number][]) => list.map(([userId, username, score, placement]) => ({ userId, username, score, placement }) as unknown as TriviaStanding);

describe('texts of the trivia show', () => {
  it('writes numbers with their unit, and a year without a separator', () => {
    expect(formatNumber(8849, { unit: 'm' })).toBe('8,849 m');
    expect(formatNumber(1917, { year: true })).toBe('1917');
    expect(formatNumber(100, { unit: '°C' })).toBe('100°C');
    expect(formatNumber(0.5)).toBe('0.5');
  });

  it('writes places and lists of names', () => {
    expect([1, 2, 3, 4, 6].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '6th']);
    expect(listNames(['Aino'])).toBe('Aino');
    expect(listNames(['Aino', 'Eetu', 'Leo'])).toBe('Aino, Eetu and Leo');
  });

  it('tells an answer of every kind in words', () => {
    const options = ['a', 'b', 'c', 'd'];
    expect(answerText({ kind: 'choice', options, stick: null }, 2)).toBe('c');
    expect(answerText({ kind: 'clues', options, stick: null }, 0)).toBe('a');
    expect(answerText({ kind: 'order', options, stick: null }, [3, 0, 1, 2])).toBe('d, a, b, c');
    expect(answerText({ kind: 'pick', options, stick: null }, [1])).toBe('b');
    expect(answerText({ kind: 'trueFalse', options: null, stick: null }, false)).toBe('False');
    expect(answerText({ kind: 'number', options: null, stick: { min: 0, max: 10, step: 1, unit: 'km' } }, 7)).toBe('7 km');
    expect(answerText({ kind: 'choice', options, stick: null }, null)).toBe('no answer');
  });

  it('has the same lines as the lengths that the server counts with', () => {
    expect(Object.keys(LINES).sort()).toEqual(Object.keys(LINE_MS).sort());
  });

  it('names a source by its article or its site', () => {
    expect(sourceName('https://en.wikipedia.org/wiki/Water_polo')).toBe('Water polo (Wikipedia)');
    expect(sourceName('https://en.wikipedia.org/wiki/P%C3%A4ij%C3%A4nne')).toBe('Päijänne (Wikipedia)');
    expect(sourceName('https://www.nasa.gov/moon')).toBe('nasa.gov');
    expect(sourceName('https://notwikipedia.org/wiki/Moon')).toBe('notwikipedia.org');
  });

  it('finds the recording of a question from its text', () => {
    // The name must stay the same, because the files in public/voice/q have been named with it
    expect(voiceOf('What is the longest river in Finland?')).toBe('q/30847f0a');
    expect(voiceOf('What is the longest river in Finland')).not.toBe('q/30847f0a');
  });
});

describe('triviaResult', () => {
  it('a player alone has a score, not a win', () => {
    expect(triviaResult({ standings: standings([ME, 'Ville', 1250, 1]) }, ME)).toMatchObject({ title: '1,250 points', alone: true, winners: [], iWon: false });
  });
  it('names the winner and a shared win', () => {
    expect(triviaResult({ standings: standings([ME, 'Ville', 300, 1], [2, 'Aino', 200, 2]) }, ME).title).toBe('You win!');
    expect(triviaResult({ standings: standings([2, 'Aino', 300, 1], [ME, 'Ville', 200, 2]) }, ME)).toMatchObject({ title: 'Aino wins', iWon: false });
    const shared = standings([2, 'Aino', 300, 1], [ME, 'Ville', 300, 1], [3, 'Eetu', 0, 3]);
    expect(triviaResult({ standings: shared }, ME).title).toBe('Shared win');
    expect(triviaResult({ standings: shared }, 3).title).toBe('Aino and Ville share the win');
    expect(triviaResult({ standings: standings([2, 'Aino', 0, 1], [ME, 'Ville', 0, 1]) }, ME).title).toBe('Draw');
  });
});

describe('revealSteps', () => {
  const step = { kind: 'choice' as const, alone: false, last: false, potSize: 100, outcome: 'won' as const, secrets: 0, boosts: 0 };
  it('shows the answer, the pot and the standings one after another', () => {
    const s = revealSteps(step);
    const times = [s.answer, s.pot, s.prize, s.standings, s.end].map(Number);
    expect(times.every(Number.isFinite)).toBe(true);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
  it('takes longer when secret chips are found in the pot, and less without a pot', () => {
    expect(revealSteps({ ...step, secrets: 2 }).end).toBeGreaterThan(revealSteps(step).end);
    expect(revealSteps({ ...step, potSize: 0 }).end).toBeLessThan(revealSteps(step).end);
  });
});

it('knows a game room from the front page of a game', () => {
  expect(['/room/ABCD', '/flag-quiz/ABCD', '/trivia/ABCD'].every(isRoomPath)).toBe(true);
  expect(['/rps', '/flag-quiz', '/trivia', '/trivia/', '/games'].some(isRoomPath)).toBe(false);
});
