import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuestionKind } from '../../../shared/trivia';
import { QuestionAnswer } from '../../src/components/trivia/answers';
import type { Clock, TriviaQuestion } from '../../src/components/trivia/types';

vi.mock('../../src/studio/sound', () => ({ studioFx: new Proxy({}, { get: () => vi.fn() }) }));

const TIME = 10_000;
const question = (kind: QuestionKind, more: Partial<TriviaQuestion> = {}) => ({
  index: 0, total: 10, topic: 'world', kind, text: 'A question', options: ['a', 'b', 'c', 'd'], stick: null, ends: null, clues: null, pot: 0, chooserId: 1,
  timeMs: TIME, remainingMs: TIME, clock: { opensAt: performance.now(), endsAt: performance.now() + TIME, timeMs: TIME }, ...more,
}) as TriviaQuestion & { clock: Clock };

const show = (q: ReturnType<typeof question>, paused = false) => {
  const onAnswer = vi.fn();
  render(<QuestionAnswer question={q} myAnswer={null} onAnswer={onAnswer} paused={paused} />);
  return onAnswer;
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('answer panels', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('an option is an answer at once', () => {
    const onAnswer = show(question('choice'));
    press('c');
    expect(onAnswer).toHaveBeenCalledWith(2);
  });

  it('true or false', () => {
    const onAnswer = show(question('trueFalse', { options: null }));
    press('False');
    expect(onAnswer).toHaveBeenCalledWith(false);
  });

  it('several things are picked and then locked', () => {
    const onAnswer = show(question('pick'));
    expect(screen.getByRole('button', { name: 'Lock it in' })).toBeDisabled();
    press('d');
    press('a');
    press('d');
    press('b');
    press('Lock it in');
    expect(onAnswer).toHaveBeenCalledWith([0, 1]);
  });

  it('puts things in order, and the last one finds its place by itself', () => {
    const onAnswer = show(question('order', { ends: ['Oldest', 'Newest'] }));
    press(/c$/);
    press(/a$/);
    press(/d$/);
    press('Lock it in');
    expect(onAnswer).toHaveBeenCalledWith([2, 0, 3, 1]);
  });

  it('the measuring stick follows the arrow keys', () => {
    const onAnswer = show(question('number', { options: null, stick: { min: 0, max: 100, step: 5, unit: 'm' } }));
    const stick = screen.getByRole('slider');
    const before = Number(stick.getAttribute('aria-valuenow'));
    fireEvent.keyDown(stick, { key: 'ArrowUp' });
    press('Lock it in');
    expect(onAnswer).toHaveBeenCalledWith(before + 5);
  });

  it('an unfinished answer is sent just before the time runs out', () => {
    const onAnswer = show(question('pick'));
    press('b');
    vi.advanceTimersByTime(TIME - 500);
    expect(onAnswer).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onAnswer).toHaveBeenCalledWith([1]);
  });

  it('nothing is sent during a pause or for a player who has not touched anything', () => {
    const paused = show(question('pick'), true);
    vi.advanceTimersByTime(TIME);
    expect(paused).not.toHaveBeenCalled();
  });
});
