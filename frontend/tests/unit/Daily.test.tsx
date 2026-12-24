import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Daily as DailyData, DailyAnswer } from '../../../shared/daily';
import { NO_CONNECTION } from '../../src/api/request';
import DailyStrip from '../../src/components/daily/DailyStrip';
import { today, untilText } from '../../src/constants/daily';
import Daily from '../../src/pages/Daily';

const { call, logout, user } = vi.hoisted(() => ({ call: vi.fn(), logout: vi.fn(), user: { id: 1, username: 'Aino' } }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 'token', user, logout }) }));
vi.mock('../../src/api/request', async original => ({ ...await original<object>(), request: call }));

const choice = { kind: 'choice' as const, stick: null, ends: null, image: null, options: ['Ten', 'Eleven', 'Twelve', 'Dozen'] };
const tasks = ['One?', 'Two?', 'Three?', 'Four?', 'Five?'].map(text => ({ ...choice, text }));
const reply = (value: number): DailyAnswer => ({ value, credit: value === 2 ? 2 : 0, solution: 2, values: null, fact: 'Twelve is right.', sources: [], id: null });
const me = { userId: 1, username: 'Aino', avatarEmoji: null, avatarColor: null, avatarImage: null, isMe: true };
let given: DailyAnswer[];

beforeEach(() => {
  localStorage.clear();
  user.id = 1;
  given = [];
  call.mockReset().mockImplementation(async (path: string, { body }: { body?: { value: number } }) => {
    if (path === '/daily/answer') { given.push(reply(body!.value)); return given[given.length - 1]; }
    const credits = given.map(a => a.credit);
    return { day: today(), tasks, answers: [...given], streak: 3, nextInMs: 3_600_000, friends: given.length === 5 ? [{ ...me, credits }, { ...me, userId: 2, username: 'Otso', isMe: false, credits: [2, 0, 0, 0, 0] }] : null } satisfies DailyData;
  });
});
const open = async () => { await act(async () => { render(<MemoryRouter><Daily /></MemoryRouter>); }); };
const press = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };

it('goes through the five tasks and shows the result with the friends', async () => {
  await open();
  for (const [i, { text }] of tasks.entries()) {
    expect(screen.getByRole('heading', { name: text })).toBeTruthy();
    expect(screen.queryByText('Twelve is right.')).toBeNull();
    await press(i === 0 ? 'Ten' : 'Twelve');
    expect(screen.getByRole('status').textContent).toBe(i === 0 ? 'Not this time' : 'Right');
    expect(screen.getByText('Twelve is right.')).toBeTruthy();
    await press(i === 4 ? 'See the result' : 'Next');
  }
  expect(screen.getByRole('heading', { name: 'Almost a perfect bowl' })).toBeTruthy();
  expect(screen.getByText('3 days in a row')).toBeTruthy();
  expect(screen.getByRole('list', { name: 'Friends today' }).textContent).toMatch(/You.*Otso/);
  render(<MemoryRouter><DailyStrip /></MemoryRouter>);
  expect(screen.getByRole('link', { name: /4 of 5 right today/ })).toBeTruthy();
});

it('an answer that did not get through can be given again', async () => {
  await open();
  call.mockImplementationOnce(async () => { throw new Error(NO_CONNECTION); });
  await press('Twelve');
  expect(screen.getByRole('alert').textContent).toBe(NO_CONNECTION);
  await press('Twelve');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('status').textContent).toBe('Right');
});

it('goes on from the task where the player stopped', async () => {
  given = [reply(2), reply(1)];
  await open();
  expect(screen.getByRole('heading', { name: 'Three?' })).toBeTruthy();
});

it('tells the time to the next bowl in hours and minutes', () => {
  expect([1, 59_000, 60_000 * 59.5, 3_600_000, 3_600_000 * 5.2].map(untilText)).toEqual(['1 min', '1 min', '1 h 0 min', '1 h 0 min', '5 h 12 min']);
});

it('the front page does not show the result of somebody else who used the same device', async () => {
  given = tasks.map(() => reply(2));
  await open();
  user.id = 2;
  render(<MemoryRouter><DailyStrip /></MemoryRouter>);
  expect(screen.queryByRole('link', { name: /right today/ })).toBeNull();
});

it('the result can be asked for again when it did not come', async () => {
  given = tasks.slice(1).map(() => reply(2));
  await open();
  const server = call.getMockImplementation()!;
  call.mockImplementation(async (path: string, options: object) => {
    if (path !== '/daily/answer') throw new Error(NO_CONNECTION);
    return server(path, options);
  });
  await press('Twelve');
  // The answer itself got through
  expect(screen.queryByRole('alert')).toBeNull();
  await press('See the result');
  expect(screen.getByRole('alert').textContent).toBe(NO_CONNECTION);
  call.mockImplementation(server);
  await press('Try again');
  expect(screen.getByRole('heading', { name: 'A perfect bowl!' })).toBeTruthy();
});
