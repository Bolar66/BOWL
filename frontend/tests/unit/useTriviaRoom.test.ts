import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShowEvent } from '../../src/components/trivia/types';
import { useTriviaRoom } from '../../src/hooks/useTriviaRoom';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ socket: null as unknown, auth: { token: 't', logout: () => {} } }));
vi.mock('socket.io-client', () => ({ io: () => made.socket }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));

const player = (userId: number, username: string) => ({ userId, username, connected: true, score: 0, streak: 0, boost: 0, secrets: 3, answered: false });
const room = { roomCode: 'ABCD', hostId: 1, solo: false, phase: 'lobby', settings: { count: 10 }, players: [player(1, 'Ville'), player(2, 'Aino')], paused: null };
const snapshot = { ...room, chat: [], hand: { secrets: [20, 40, 60], hidden: {} }, myAnswer: null, opening: null, chips: null, offer: null, question: null, reveal: null, over: null };
const question = {
  index: 0, total: 10, topic: 'world', kind: 'choice', text: 'A question', options: ['a', 'b', 'c', 'd'], stick: null, ends: null, clues: null, pot: 60, chooserId: 1,
  timeMs: 15_000, remainingMs: 17_000,
};
const reveal = {
  index: 0, topic: 'world', kind: 'choice', text: 'A question', options: ['a', 'b', 'c', 'd'], stick: null, ends: null, clues: null, solution: 1, values: null, fact: null, sources: [],
  pot: { size: 60, chooserId: 1, outcome: 'stolen', secrets: [] }, boosts: [], alone: false, last: false, nextInMs: 9000,
  results: [
    { userId: 1, value: 0, points: 0, bonus: 0, correct: false, closest: false, pot: 0 },
    { userId: 2, value: 1, points: 140, bonus: 0, correct: true, closest: false, pot: 60 },
  ],
};

describe('useTriviaRoom', () => {
  let socket: FakeSocket;
  beforeEach(() => {
    vi.useFakeTimers();
    socket = Object.assign(new FakeSocket(), { disconnect: vi.fn(), removeAllListeners: vi.fn(), close: vi.fn() });
    made.socket = socket;
  });
  afterEach(() => { vi.useRealTimers(); });

  function setup() {
    const { result } = renderHook(() => useTriviaRoom('ABCD'));
    socket.receive('connect');
    socket.receive('tv:state', snapshot);
    return result;
  }

  it('joins the room and shows what the server tells', () => {
    const result = setup();
    expect(socket.sent).toContainEqual({ event: 'tv:join', payload: { roomCode: 'ABCD' } });
    expect(result.current.view).toMatchObject({ phase: 'lobby', room: { roomCode: 'ABCD' } });
  });

  it('a question opens only after the host has read it', () => {
    const result = setup();
    const now = performance.now();
    socket.receive('tv:question', question);
    expect(result.current.view?.question?.clock.opensAt).toBeCloseTo(now + 2000, -1);
    expect(result.current.view?.question?.clock.endsAt).toBeCloseTo(now + 17_000, -1);
  });

  it('sends the answer with the number of the question', () => {
    const result = setup();
    socket.receive('tv:question', question);
    act(() => result.current.answer(3));
    expect(socket.sent.at(-1)).toEqual({ event: 'tv:answer', payload: { index: 0, value: 3 } });
    expect(result.current.view?.myAnswer).toBe(3);
  });

  it('adds the points when the answer is shown and the pot when it flies to its winner', () => {
    const result = setup();
    socket.receive('tv:question', question);
    // The server tells the new scores at once, and the page shows them in time with the show
    socket.receive('tv:room', { ...room, phase: 'reveal', players: [player(1, 'Ville'), { ...player(2, 'Aino'), score: 200 }] });
    socket.receive('tv:reveal', reveal);
    const score = () => result.current.view?.shown[2]?.score;
    expect(score()).toBe(0);
    act(() => { vi.advanceTimersByTime(4000); });
    expect(score()).toBe(140);
    act(() => { vi.advanceTimersByTime(6000); });
    expect(score()).toBe(200);
  });

  it('gives a new listener the present state and then the events one by one', () => {
    const result = setup();
    const seen: ShowEvent['type'][] = [];
    act(() => { result.current.subscribe(event => { seen.push(event.type); }); });
    expect(seen).toEqual(['sync']);
    socket.receive('tv:question', question);
    expect(seen).toContain('question');
  });

  it('tells why a room cannot be joined', () => {
    const { result } = renderHook(() => useTriviaRoom('ABCD'));
    socket.receive('tv:joinRejected', { message: 'The room is full' });
    expect(result.current.rejected).toBe('The room is full');
  });
});
