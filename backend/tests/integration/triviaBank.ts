import { TOPICS, type Topic } from '../../../shared/trivia';
import type { TriviaQuestion } from '../../src/games/trivia/questions/types';

// A small set of questions for the integration tests, with three of every kind in every topic. The tests do not
// depend on the real questions this way, and every game has all kinds of questions.
function questionsOf(topic: Topic): TriviaQuestion[] {
  return [1, 2, 3].flatMap((n): TriviaQuestion[] => {
    const base = (kind: string) => ({ id: `${topic}/${kind}-${n}`, topic, text: `${topic} ${kind} ${n}?`, sources: ['https://example.com'] });
    const wrong: [string, string, string] = ['Wrong 1', 'Wrong 2', 'Wrong 3'];
    return [
      { ...base('choice'), kind: 'choice', answer: 'Right', wrong },
      { ...base('number'), kind: 'number', answer: 1950, stick: { min: 1900, max: 2000, step: 1, year: true } },
      {
        ...base('order'), kind: 'order', ends: ['vanhin', 'uusin'], format: { year: true },
        items: [{ name: 'A', value: 1901 }, { name: 'B', value: 1902 }, { name: 'C', value: 1903 }, { name: 'D', value: 1904 }],
      },
      { ...base('pick'), kind: 'pick', right: ['Right 1', 'Right 2'], wrong: ['Wrong 1', 'Wrong 2', 'Wrong 3', 'Wrong 4'] },
      { ...base('clues'), kind: 'clues', clues: ['Vaikea vihje', 'Vihje', 'Helppo vihje'], answer: 'Right', wrong },
      { ...base('trueFalse'), kind: 'trueFalse', answer: true },
    ];
  });
}

export const QUESTIONS = Object.fromEntries(TOPICS.map(topic => [topic, questionsOf(topic)])) as Record<Topic, TriviaQuestion[]>;
