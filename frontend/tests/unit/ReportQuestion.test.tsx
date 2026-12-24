import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import ReportQuestion from '../../src/components/trivia/ReportQuestion';
import ThrowTray, { ThrownNotes } from '../../src/components/trivia/ThrowTray';
import type { ShowListener, TriviaPlayer, TriviaView } from '../../src/components/trivia/types';

const { report } = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock('../../src/api/feedback', () => ({ reportQuestion: report }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 'token' }) }));
beforeEach(() => { report.mockReset().mockResolvedValue(undefined); });

it('the first tap already reports the question, and the reason follows it', async () => {
  let arrived = () => {};
  report.mockReturnValueOnce(new Promise<void>(done => { arrived = done; }));
  render(<ReportQuestion id="food/kfc" />);
  fireEvent.click(screen.getByRole('button', { name: 'Something wrong?' }));
  await waitFor(() => expect(report).toHaveBeenCalledWith('token', 'food/kfc', null));
  fireEvent.click(screen.getByRole('button', { name: 'Spelling' }));
  expect(screen.getByRole('status').textContent).toContain('Reported, thank you');
  // The reason waits for the report itself
  expect(report).toHaveBeenCalledOnce();
  arrived();
  await waitFor(() => expect(report).toHaveBeenLastCalledWith('token', 'food/kfc', 'typo'));
});

it('a report that failed can be sent again', async () => {
  report.mockRejectedValueOnce(new Error('No connection'));
  render(<ReportQuestion id="food/kfc" />);
  fireEvent.click(screen.getByRole('button', { name: 'Something wrong?' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Sending failed. Try again' }));
  expect(await screen.findByRole('button', { name: 'Unclear' })).toBeTruthy();
});

const player = (userId: number, username: string) => ({ userId, username, connected: true }) as TriviaPlayer;

it('things are thrown at the chosen player, and at the host if that player leaves', () => {
  const thrown = vi.fn();
  const { rerender } = render(<ThrowTray others={[player(2, 'Aino'), player(3, 'Otso')]} onThrow={thrown} />);
  fireEvent.click(screen.getByRole('button', { name: 'Throw something' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Otso' }));
  fireEvent.click(screen.getByRole('button', { name: 'Throw a tomato' }));
  expect(thrown).toHaveBeenLastCalledWith(3, 'tomato');
  rerender(<ThrowTray others={[player(2, 'Aino')]} onThrow={thrown} />);
  fireEvent.click(screen.getByRole('button', { name: 'Throw a rose' }));
  expect(thrown).toHaveBeenLastCalledWith(0, 'rose');
});

it('without the studio the throws are told in words', async () => {
  let tell: ShowListener = () => {};
  render(<ThrownNotes players={[player(1, 'Ville'), player(2, 'Aino')]} myId={1} subscribe={listener => { tell = listener; return () => {}; }} />);
  tell({ type: 'thrown', from: 2, to: 1, what: 'tomato' }, {} as TriviaView, 0);
  expect(await screen.findByText(/threw a tomato at you/)).toBeTruthy();
  tell({ type: 'thrown', from: 1, to: 0, what: 'confetti' }, {} as TriviaView, 0);
  expect(await screen.findByText(/threw confetti at the host/)).toBeTruthy();
});
