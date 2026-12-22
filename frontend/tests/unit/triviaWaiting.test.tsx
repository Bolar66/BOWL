import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AnswerCard from '../../src/components/trivia/AnswerCard';
import Waiting from '../../src/components/trivia/Waiting';
import { awaited } from '../../src/components/trivia/awaited';
import type { AnsweredQuestion, TriviaPlayer, TriviaView } from '../../src/components/trivia/types';

const player = (userId: number, more: Partial<TriviaPlayer> = {}) => ({ userId, username: `Player${userId}`, connected: true, score: 0, streak: 0, boost: 0, secrets: 3, answered: false, ...more }) as TriviaPlayer;
const view = (more: object) => ({
  room: { players: [player(1), player(2), player(3, { connected: false })] }, chips: null, offer: null, question: null, opening: null, reveal: null, answered: [], ...more,
}) as unknown as TriviaView;
const chips = (more: object) => view({ chips: { earned: [], secret: false, done: [], hid: [], ...more } });
const clock = { opensAt: 0, endsAt: Infinity, timeMs: 0 };

describe('whom the others wait for', () => {
  it('the one who chooses the topic, until it is chosen', () => {
    expect(awaited(view({ offer: { chooserId: 2, picked: null } }))).toEqual([2]);
    expect(awaited(view({ offer: { chooserId: 2, picked: 'food' } }))).toEqual([]);
  });

  it('the ones who have not answered and are still there', () => {
    expect(awaited(view({ question: {} }))).toEqual([1, 2]);
    expect(awaited(view({ question: {}, answered: [1] }))).toEqual([2]);
  });

  it('the ones who have a chip to put', () => {
    expect(awaited(chips({ earned: [{ userId: 1, value: 20 }] }))).toEqual([1]);
    expect(awaited(chips({ secret: true }))).toEqual([1, 2]);
    expect(awaited(chips({ secret: true, hid: [1], done: [2] }))).toEqual([]);
  });

  it('nobody while the answer is shown', () => {
    expect(awaited(view({ reveal: {} }))).toEqual([]);
  });
});

describe('the note about waiting', () => {
  const show = (count: number, choosing = false) => render(<Waiting players={Array.from({ length: count }, (_, i) => player(i + 1))} choosing={choosing} clock={clock} paused={false} ref={createRef()} />);
  it('tells who is choosing', () => {
    show(1, true);
    expect(screen.getByRole('status')).toHaveTextContent('Player1 is choosing a topic');
  });
  it('names two players, and counts more of them', () => {
    const { unmount } = show(2);
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for Player1 and Player2');
    unmount();
    show(3);
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for 3 players');
  });
});

describe('the card about the answer', () => {
  const base = { index: 0, topic: 'world', text: 'A question', options: ['a', 'b', 'c', 'd'], stick: null, ends: null, clues: null, solution: 1, sources: [], fact: 'All bats can see.' };
  it('has the right answer and the explanation', () => {
    render(<AnswerCard question={{ ...base, kind: 'choice' } as unknown as AnsweredQuestion} ref={createRef()} />);
    const card = screen.getByRole('complementary', { name: 'About the answer' });
    expect(card).toHaveTextContent('b');
    expect(card).toHaveTextContent('All bats can see.');
  });
  it('leaves a list of answers to the big screen', () => {
    render(<AnswerCard question={{ ...base, kind: 'pick', solution: [0, 1, 2] } as unknown as AnsweredQuestion} ref={createRef()} />);
    expect(screen.getByRole('complementary')).toHaveTextContent(/^All bats can see\.$/);
  });
});
