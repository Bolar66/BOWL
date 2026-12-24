import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import XRay from '../../src/xray/XRay';
import XRayKey from '../../src/xray/XRayKey';
import { clearMessages, findAnswer, hasField, record, type Message } from '../../src/xray/log';

beforeEach(() => clearMessages());

let id = 0;
const from = (channel: Message['channel'], name: string, data: unknown, at = 0, out = false): Message => ({ id: ++id, at, channel, out, name, data });

describe('where the answer is', () => {
  it('no message has the answer before the reveal', () => {
    const list = [
      from('/trivia', 'tv:reveal', { index: 0, solution: 2 }),
      from('/trivia', 'tv:question', { index: 1, options: ['a', 'b'] }, 1000),
      from('/trivia', 'tv:answer', { index: 1, value: 0 }, 1500, true),
      from('/trivia', 'tv:answered', { userId: 3 }, 2000),
    ];
    expect(findAnswer(list)).toMatchObject({ thing: 'Question 2', brought: null, since: 2 });
    const reveal = from('/trivia', 'tv:reveal', { index: 1, solution: 1 }, 9400);
    expect(findAnswer([...list, reveal])).toMatchObject({ brought: reveal, afterMs: 8400, since: 2 });
  });

  it('an answer that leaks inside another message is found', () => {
    const leak = from('/flags', 'fq:room', { players: [{ hints: { correctOption: 3 } }] }, 200);
    expect(findAnswer([from('/flags', 'fq:question', { index: 0 }), leak])?.brought).toBe(leak);
  });

  it('a draw tells the hands as well, and a game without secrets tells nothing', () => {
    const draw = from('', 'round:retry', { reason: 'draw', results: [] }, 50);
    expect(findAnswer([from('', 'round:start', { roundNumber: 4 }), draw])).toMatchObject({ thing: 'Round 4', brought: draw });
    expect(findAnswer([from('/shuffleboard', 'sb:thrown', {})])).toBeNull();
    expect(findAnswer([])).toBeNull();
    expect(hasField(null, 'solution')).toBe(false);
  });
});

// In a cup every message has the whole state, so a round opens when the phase changes
describe('a knockout cup', () => {
  const cup = (phase: string, shown: object | null, at: number) => from('/knockout', 'ko:room', { phase, cup: { round: 2, picked: [true, false], shown } }, at);

  it('the hands are looked for from the start of the round, not from the latest message', () => {
    const list = [cup('shown', { hands: ['rock', 'paper'] }, 0), cup('pick', null, 1000), cup('pick', null, 2000)];
    expect(findAnswer(list)).toMatchObject({ thing: 'Round 2', brought: null, since: 2 });
    expect(findAnswer([...list, cup('shown', { hands: ['rock', 'rock'] }, 4000)])).toMatchObject({ afterMs: 3000, since: 2 });
  });
});

describe('the panel', () => {
  it('opens and closes with X, but not while something is written', async () => {
    render(<><input aria-label="Chat" /><XRayKey /></>);
    fireEvent.keyDown(screen.getByLabelText('Chat'), { key: 'x' });
    expect(screen.queryByRole('complementary')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'x' });
    expect(await screen.findByRole('complementary')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'X' });
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('a message can be read while the game goes on', () => {
    render(<XRay onClose={() => {}} />);
    act(() => record('/trivia', false, 'tv:question', { index: 0, text: 'x'.repeat(5000) }));
    expect(screen.getByRole('status').textContent).toContain('Question 1 is open. The answer has not been sent.');
    fireEvent.click(screen.getByRole('button', { name: /tv:question/ }));
    // Long texts are cut
    expect(screen.getByText(/x… \(5\.0 kB\)/)).toBeTruthy();
    act(() => record('/trivia', false, 'tv:reveal', { index: 0, solution: 3 }));
    expect(screen.queryByRole('button', { name: /tv:reveal/ })).toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/The answer came \d+\.\d s after question 1 opened/);
    fireEvent.click(screen.getByRole('button', { name: '1 new message' }));
    fireEvent.click(screen.getByRole('button', { name: /tv:reveal/ }));
    expect(screen.getByText('"solution": 3').className).toBe('found');
  });

  it('in a practice game only the seal of the next hand is known', () => {
    render(<XRay onClose={() => {}} />);
    act(() => record('/practice', false, 'POST /practice/hand', { round: 1, hand: 'rock', seal: 'abcdef0123456789ffff' }));
    expect(screen.getByText('abcdef0123456789…')).toBeTruthy();
  });
});
