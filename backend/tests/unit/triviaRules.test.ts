import { describe, expect, it } from 'vitest';
import type { TriviaQuestion } from '../../src/games/trivia/questions';
import { shuffle } from '../../src/games/trivia/random';
import { bestTopic, drawQuestion, offerTopics, planKinds, rank, type Seen } from '../../src/games/trivia/rules';
import { TOPICS, type QuestionKind } from '../../../shared/trivia';

const first = () => 0;

describe('topics', () => {
  it('all topics rise from the bowl, except the previous one', () => {
    expect(offerTopics(TOPICS, null).sort()).toEqual([...TOPICS].sort());
    expect(offerTopics(TOPICS, 'sport').sort()).toEqual(TOPICS.filter(t => t !== 'sport').sort());
  });

  it('the previous topic comes back when there are no others', () => {
    expect(offerTopics(['sport', 'world'], 'sport')).toEqual(['world']);
    expect(offerTopics(['sport'], 'sport')).toEqual(['sport']);
  });
});

describe('drawing questions', () => {
  const q = (id: string, kind: QuestionKind) => ({ id, kind }) as TriviaQuestion;
  const bank = [q('c1', 'choice'), q('c2', 'choice'), q('n1', 'number'), q('n2', 'number')];
  const none = new Map<string, Seen>();
  const draws = (used: Set<string>, seen: Map<string, Seen>) =>
    new Set(Array.from({ length: 100 }, () => drawQuestion(bank, 'number', used, seen).id));

  it('gives the wanted kind when everything is equally new', () => {
    expect(draws(new Set(), none)).toEqual(new Set(['n1', 'n2']));
  });

  it('never repeats a question in a room before the topic has been used up', () => {
    const used = new Set<string>();
    for (let i = 0; i < bank.length; i++) {
      const drawn = drawQuestion(bank, 'number', used, none);
      expect(used.has(drawn.id)).toBe(false);
      used.add(drawn.id);
    }
    expect(used.size).toBe(4);
    expect(bank).toContain(drawQuestion(bank, 'number', used, none));
  });

  it('prefers a new question, even if it is of another kind', () => {
    const once = { players: 1, times: 1 };
    expect(draws(new Set(), new Map([['n1', once], ['n2', once], ['c1', once]]))).toEqual(new Set(['c2']));
  });

  it('when all are old, takes the one that is familiar to the fewest players, and then the fewest times', () => {
    const seen = new Map([
      ['c1', { players: 3, times: 3 }], ['c2', { players: 1, times: 9 }], ['n1', { players: 1, times: 2 }], ['n2', { players: 2, times: 2 }],
    ]);
    expect(draws(new Set(), seen)).toEqual(new Set(['n1']));
    expect(draws(new Set(['n1']), seen)).toEqual(new Set(['c2']));
  });

  it('four players with different histories get only questions that are new to all of them while there are any', () => {
    // Each player has already had five different questions on their own, and five are new to everyone
    const topic = Array.from({ length: 25 }, (_, i) => q(`q${i}`, 'choice'));
    const seen = new Map(topic.slice(0, 20).map(t => [t.id, { players: 1, times: 1 }]));
    const used = new Set<string>();
    for (let i = 0; i < 5; i++) used.add(drawQuestion(topic, 'choice', used, seen).id);
    expect([...used].sort()).toEqual(['q20', 'q21', 'q22', 'q23', 'q24']);
  });

  it('every game has all kinds of questions, mostly choices and number guesses', () => {
    for (const [count, least] of [[10, 3], [15, 3], [20, 6]] as const) {
      const plan = planKinds(count);
      expect(plan).toHaveLength(count);
      expect(new Set(plan).size).toBe(6);
      expect(plan.filter(k => k === 'number').length).toBeGreaterThanOrEqual(least);
    }
  });

  it('a shuffle keeps every item', () => {
    expect(shuffle([1, 2, 3, 4], first)).toEqual([2, 3, 4, 1]);
    expect(shuffle([1, 2, 3, 4, 5, 6]).sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('results', () => {
  it('equal scores share a place, and the next one is skipped', () => {
    const p = (userId: number, score: number) => ({ userId, score, correct: 0, answerMs: 0 });
    expect(rank([p(1, 100), p(2, 300), p(3, 300), p(4, 50)]).map(r => [r.userId, r.placement])).toEqual([[2, 1], [3, 1], [1, 3], [4, 4]]);
  });

  it('the best topic has the best average, not the most questions', () => {
    expect(bestTopic([{ topic: 'sport', points: 60 }, { topic: 'sport', points: 60 }, { topic: 'world', points: 110 }])).toBe('world');
    expect(bestTopic([{ topic: 'sport', points: 0 }])).toBeNull();
    expect(bestTopic([])).toBeNull();
  });
});
