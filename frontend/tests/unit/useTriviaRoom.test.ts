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
  pot: { size: 60, chooserId: 1, outcome: 'stolen', secrets: [] }, boosts: [], alone: false, last: false, nextInMs: 9000, elapsedMs: 0,
  results: [
    { userId: 1, value: 0, points: 0, bonus: 0, correct: false, closest: false, pot: 0 },
    { userId: 2, value: 1, points: 140, bonus: 0, correct: true, closest: false, pot: 60 },
  ],
};

describe('useTriviaRoom', () => {
  let socket: FakeSocket;
  beforeEach(() => {
    vi.useFakeTimers();
    socket = new FakeSocket();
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

  it('a table of Ten Bowls: each turn has a clock of its own', () => {
    const result = setup();
    const listener = vi.fn();
    act(() => { result.current.subscribe(listener); });
    const now = performance.now();
    const table = { index: 0, total: 3, topic: 'food', text: 'Which?', options: ['a', 'b'], right: 1, opened: [], seats: [], turn: 1, turnId: 1, worth: 20, move: null, first: true, over: null, timeMs: 25_000, remainingMs: 30_000 };
    socket.receive('tv:table', { what: 'new', table });
    expect(result.current.view).toMatchObject({ phase: 'ten', question: null, table: { text: 'Which?', turnId: 1 } });
    expect(result.current.view?.table?.clock.opensAt).toBeCloseTo(now + 5_000, -1);
    socket.receive('tv:table', { what: 'turn', table: { ...table, turn: 2, turnId: 2, timeMs: 20_000, remainingMs: 20_000 } });
    expect(result.current.view?.table?.clock.endsAt).toBeCloseTo(now + 20_000, -1);
    expect(listener.mock.calls.map(([event]) => event as ShowEvent).filter(e => e.type === 'table')).toEqual([{ type: 'table', what: 'new' }, { type: 'table', what: 'turn' }]);
  });

  it('gives a new listener the present state and then the events one by one', () => {
    const result = setup();
    const seen: ShowEvent['type'][] = [];
    act(() => { result.current.subscribe(event => { seen.push(event.type); }); });
    expect(seen).toEqual(['sync']);
    socket.receive('tv:question', question);
    expect(seen).toContain('question');
  });

  // The clock of the server is a minute ahead of the device, and its answers take 40 ms there and 40 ms back
  const AHEAD_MS = 60_000;
  function setupWithClock() {
    socket.onAsk = (_event, answer) => {
      setTimeout(() => { const now = performance.now() + AHEAD_MS; setTimeout(() => answer(null, now), 40); }, 40);
    };
    const result = setup();
    act(() => { vi.advanceTimersByTime(3000); });
    return result;
  }

  it('shows a step a moment after it was sent, however long it was on the way', () => {
    const result = setupWithClock();
    const now = performance.now();
    socket.receive('tv:question', { ...question, at: now + AHEAD_MS - 100 });
    expect(result.current.view?.question).toBeNull();
    act(() => { vi.advanceTimersByTime(150); });
    // The clock counts from the moment when the question was sent
    expect(result.current.view?.question?.clock.opensAt).toBeCloseTo(now - 100 + 2000, -1);
  });

  it('a message that was held up is shown at once, and the show hears how late it is', () => {
    const result = setupWithClock();
    const heard: [string, number][] = [];
    act(() => { result.current.subscribe((event, _view, late) => { heard.push([event.type, late]); }); });
    const now = performance.now();
    socket.receive('tv:question', { ...question, at: now + AHEAD_MS - 3000 });
    expect(result.current.view?.question?.clock.endsAt).toBeCloseTo(now - 3000 + 17_000, -1);
    expect(heard.at(-1)![0]).toBe('question');
    expect(heard.at(-1)![1]).toBeCloseTo(2750, -1);
  });

  it('news waits for a step that was sent before it', () => {
    const result = setupWithClock();
    const now = performance.now() + AHEAD_MS;
    socket.receive('tv:question', { ...question, at: now });
    socket.receive('tv:answered', { userId: 2, at: now + 10 });
    expect(result.current.view?.answered).toEqual([]);
    act(() => { vi.advanceTimersByTime(260); });
    expect(result.current.view?.answered).toEqual([2]);
  });

  it('asks for the present state after a while in the background', () => {
    setup();
    const joins = () => socket.sent.filter(m => m.event === 'tv:join').length;
    const hide = (hidden: boolean) => {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    };
    expect(joins()).toBe(1);
    hide(true);
    vi.advanceTimersByTime(300);
    hide(false);
    expect(joins()).toBe(1);
    hide(true);
    vi.advanceTimersByTime(5000);
    hide(false);
    expect(joins()).toBe(2);
    vi.restoreAllMocks();
  });

  it('knows who has put all their chips', () => {
    const result = setup();
    socket.receive('tv:chips', { earned: [{ userId: 1, value: 20 }], secret: true, done: [], hid: [], pots: {}, timeMs: 15_000, remainingMs: 15_000 });
    socket.receive('tv:chipsDone', { userId: 2 });
    expect(result.current.view?.chips?.done).toEqual([2]);
    socket.receive('tv:chipDropped', { userId: 1, topic: 'food', value: 20, pots: { food: 40 }, timeMs: 9000, remainingMs: 5000 });
    expect(result.current.view?.chips).toMatchObject({ earned: [], pots: { food: 40 } });
    // The break got shorter
    expect(result.current.view!.chips!.clock.endsAt).toBeCloseTo(performance.now() + 5000, -1);
  });

  it('tells why a room cannot be joined', () => {
    const { result } = renderHook(() => useTriviaRoom('ABCD'));
    socket.receive('tv:joinRejected', { message: 'The room is full' });
    expect(result.current.rejected).toBe('The room is full');
  });
});
