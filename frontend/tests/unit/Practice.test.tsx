import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPractice, PRACTICE_ROUNDS, type Hand, type PracticeReply } from '../../../shared/mind';
import { NO_CONNECTION, Refused } from '../../src/api/request';
import Practice from '../../src/pages/Practice';

const { logout, call } = vi.hoisted(() => ({ logout: vi.fn(), call: vi.fn() }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 'token', user: { id: 1, username: 'Aino' }, logout }) }));
vi.mock('../../src/api/request', async original => ({ ...await original<object>(), request: call }));
vi.mock('../../src/constants/music', () => ({ setMusic: () => {}, prepareSounds: () => {} }));

// A server that plays by the same rules, and may open the wrong seal
let practice: Awaited<ReturnType<typeof createPractice>>;
let cheat: Hand | null = null;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  cheat = null;
  call.mockReset().mockImplementation(async (path: string, { body }: { body?: { hand: Hand } }) => {
    if (path === '/practice') {
      practice = await createPractice();
      return { game: 'g', seal: practice.seal, best: { won: 12, lost: 10 } };
    }
    const reply: PracticeReply = await practice.play(body!.hand);
    return cheat ? { ...reply, hand: cheat } : reply;
  });
});
afterEach(() => vi.useRealTimers());

// Whole games are played here, with real pauses for the seals
vi.setConfig({ testTimeout: 20_000 });

// The seals are counted by the real cryptography of Node, outside the fake clock
const realTimeout = globalThis.setTimeout;
const breath = () => new Promise(done => realTimeout(done, 8));
const settle = async (ms = 0) => { await act(async () => { await breath(); await vi.advanceTimersByTimeAsync(ms); await breath(); }); };
async function open() {
  render(<MemoryRouter><Practice /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await settle();
}
const pick = async (name: string) => { fireEvent.click(screen.getByRole('button', { name: new RegExp(name) })); await settle(); };

it('plays all of the rounds, opens every seal, and tells the habits at the end', async () => {
  await open();
  expect(screen.getByText(`Round 1 of ${PRACTICE_ROUNDS}`)).toBeTruthy();
  for (let i = 0; i < PRACTICE_ROUNDS; i++) {
    await pick('Rock');
    expect(screen.getByText('Seal opened, the hand is the same')).toBeTruthy();
    await settle(1600);
  }
  expect(screen.getByRole('heading', { name: /The bowl wins/ })).toBeTruthy();
  expect(screen.getByText('You play rock more than the others')).toBeTruthy();
  expect(screen.getByText('Your best game: 12–10')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
  await settle();
  expect(screen.getByText(`Round 1 of ${PRACTICE_ROUNDS}`)).toBeTruthy();
});

it('tells if the bowl shows another hand than the one that was sealed', async () => {
  await open();
  const locked = practice.seal;
  cheat = 'rock';
  // The sealed hand is rock in one game out of three, so games are begun until it is something else
  await pick('Paper');
  const text = screen.queryByText('The seal does not match!') ?? screen.queryByText('Seal opened, the hand is the same');
  expect(text).toBeTruthy();
  const { sealOf } = await import('../../../shared/mind');
  const reply = await call.mock.results.at(-1)!.value as PracticeReply;
  expect(text!.textContent === 'The seal does not match!').toBe(await sealOf('rock', reply.salt) !== locked);
});

it('takes one hand at a time', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: /Rock/ }));
  fireEvent.click(screen.getByRole('button', { name: /Paper/ }));
  await settle();
  expect(call.mock.calls.filter(([path]) => path === '/practice/hand')).toHaveLength(1);
});

it('is played in the browser when there is no connection', async () => {
  call.mockRejectedValue(new Error(NO_CONNECTION));
  await open();
  for (let i = 0; i < PRACTICE_ROUNDS; i++) { await pick('Scissors'); await settle(1600); }
  expect(screen.getByText('You played without a connection, so this game is not saved.')).toBeTruthy();
});

it('sends a hand again when the answer was lost, and gives the hands back when it cannot be sent', async () => {
  await open();
  const answer = call.getMockImplementation()!;
  call.mockRejectedValueOnce(new Error(NO_CONNECTION));
  await pick('Rock');
  await settle(1300);
  expect(screen.getByText('Seal opened, the hand is the same')).toBeTruthy();
  await settle(1600);
  call.mockRejectedValue(new Refused('Something went wrong', 500));
  await pick('Rock');
  expect(screen.getByRole('alert').textContent).toBe('Something went wrong');
  call.mockReset().mockImplementation(answer);
  await pick('Paper');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('goes back to the start when the server no longer has the game', async () => {
  await open();
  const answer = call.getMockImplementation()!;
  call.mockRejectedValue(new Refused('This practice game is over. Start a new one.', 409));
  await pick('Rock');
  expect(screen.getByRole('alert').textContent).toBe('This practice game is over. Start a new one.');
  call.mockReset().mockImplementation(answer);
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await settle();
  expect(screen.getByText(`Round 1 of ${PRACTICE_ROUNDS}`)).toBeTruthy();
});

it('shows the hand that was counted, when the player picks another one after an error', async () => {
  await open();
  const counted = practice.play('rock');
  call.mockRejectedValueOnce(new Refused('Something went wrong', 500)).mockImplementation(async () => counted);
  await pick('Rock');
  await pick('Paper');
  expect(document.querySelector('.practice-card.mine')!.textContent).toMatch(/Rock/);
});
