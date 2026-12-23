import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlagOver } from '../../src/components/flags/types';
import { flagFx } from '../../src/constants/sound';
import { useFlagRoom } from '../../src/hooks/useFlagRoom';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ socket: null as unknown, auth: { token: 't', user: { id: 1, username: 'Ville' }, logout: vi.fn() } }));
vi.mock('socket.io-client', () => ({ io: () => made.socket }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));

const player = (userId: number, username: string) => ({ userId, username, avatarEmoji: null, avatarColor: null, avatarImage: null, connected: true, score: 0, answered: false });
const settings = { level: 'tourist', count: 10 };
const room = { roomCode: 'ABCD', hostId: 1, solo: false, phase: 'lobby', settings, players: [player(1, 'Ville'), player(2, 'Aino')], paused: null, practice: null };
const state = { ...room, startsInMs: null, question: null, myAnswered: false, hintsLeft: 3, reveal: null, over: null, chat: [] };
const question = (index: number) => ({ index, total: 10, kind: 'choice', display: 'normal', image: 'x', options: [{ label: 'a' }, { label: 'b' }], name: null, timeMs: 15_000, remainingMs: 15_000 });
const result = (userId: number, correctness: string, streak = 0) => ({ userId, correctness, points: 0, label: null, streak, streakBonus: 0 });
const reveal = (index: number, mine: string, streak = 0) => ({ index, code: 'fi', name: 'Finland', image: 'x', kind: 'choice', correctOption: 0, truth: null, results: [result(2, 'wrong'), result(1, mine, streak)] });
const over = { standings: [], summary: [], fact: null, level: 'tourist', levelLabel: 'Tourist', count: 10, newRecord: false, previousBest: null, practice: false } as unknown as FlagOver;

describe('useFlagRoom', () => {
  let socket: FakeSocket & { disconnect: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    made.auth.logout.mockClear();
    socket = Object.assign(new FakeSocket(), { disconnect: vi.fn() });
    made.socket = socket;
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  function setup(first: object = state) {
    const hook = renderHook(() => useFlagRoom('ABCD'));
    socket.receive('connect');
    socket.receive('fq:state', first);
    return hook;
  }
  const inQuestion = (index = 0) => {
    const hook = setup({ ...state, phase: 'question' });
    socket.receive('fq:question', question(index));
    return hook;
  };

  it('joins the room, and leaves it when the page is closed', () => {
    const { result: page, unmount } = setup();
    expect(socket.sent).toContainEqual({ event: 'fq:join', payload: { roomCode: 'ABCD' } });
    expect(page.current).toMatchObject({ phase: 'lobby', isHost: true, hintsLeft: 3, connected: true });
    unmount();
    expect(socket.sent.at(-1)).toEqual({ event: 'fq:leave', payload: undefined });
    expect(socket.disconnect).toHaveBeenCalled();
  });

  it('tells why joining failed, and logs out when the login is no longer valid', () => {
    const { result: page } = setup();
    socket.receive('fq:joinRejected', { message: 'The room is full' });
    expect(page.current.rejected).toBe('The room is full');
    socket.receive('connect_error', new Error('websocket error'));
    expect(made.auth.logout).not.toHaveBeenCalled();
    socket.receive('connect_error', new Error('Invalid token'));
    expect(made.auth.logout).toHaveBeenCalled();
  });

  it('the countdown is there also after a reload, and it ends with the first flag', () => {
    const { result: page } = setup({ ...state, phase: 'starting', startsInMs: 2_000 });
    expect(page.current.startingAt).toBe(Date.now() + 2_000);
    socket.receive('fq:question', question(0));
    expect(page.current.startingAt).toBeNull();
  });

  it('sends one answer to a question', () => {
    const { result: page } = inQuestion();
    act(() => page.current.answer(1));
    act(() => page.current.answer(0));
    expect(socket.sent.filter(m => m.event === 'fq:answer')).toEqual([{ event: 'fq:answer', payload: { index: 0, value: 1 } }]);
    expect(page.current.myAnswer).toEqual({ index: 0, value: 1 });
    socket.receive('fq:question', question(1));
    expect(page.current.myAnswer).toBeNull();
    act(() => page.current.answer(0));
    expect(socket.sent.at(-1)).toEqual({ event: 'fq:answer', payload: { index: 1, value: 0 } });
  });

  it('does not send an answer during a pause, and the time goes on from where it stopped', () => {
    const { result: page } = inQuestion();
    socket.receive('fq:room', { ...room, phase: 'question', paused: { byName: 'Aino', ready: [2], total: 2 } });
    act(() => page.current.answer(1));
    expect(socket.sent.some(m => m.event === 'fq:answer')).toBe(false);
    expect(page.current).toMatchObject({ paused: true, iAmReady: false });
    act(() => page.current.toggleReady());
    expect(socket.sent.at(-1)).toEqual({ event: 'fq:ready', payload: { ready: true } });
    vi.advanceTimersByTime(60_000);
    socket.receive('fq:resumed', { question: { ...question(0), remainingMs: 9_000 } });
    expect(page.current.question).toMatchObject({ remainingMs: 9_000, receivedAt: Date.now() });
  });

  it('marks who has answered, and forgets the marks in the next question', () => {
    const { result: page } = inQuestion();
    socket.receive('fq:answered', { userId: 2, elapsedMs: 1200 });
    expect(page.current.marks).toMatchObject([{ player: { username: 'Aino', answered: true }, elapsedMs: 1200 }]);
    socket.receive('fq:question', question(1));
    expect(page.current.marks).toEqual([]);
  });

  it('asks for a hint and shows it', () => {
    const { result: page } = inQuestion();
    act(() => page.current.askHint(0, 'fifty'));
    expect(socket.sent.at(-1)).toEqual({ event: 'fq:hint', payload: { index: 0, type: 'fifty' } });
    socket.receive('fq:hint', { index: 0, removed: [2, 3], hintsLeft: 2 });
    expect(page.current).toMatchObject({ hint: { index: 0, removed: [2, 3] }, hintsLeft: 2 });
  });

  it('collects the own results, and is quiet about a reveal that comes too late', () => {
    // The clock of the server is 50 seconds ahead of this device
    const serverNow = () => performance.now() + 50_000;
    socket.onAsk = (_event, answer) => answer(null, serverNow());
    const { result: page } = inQuestion();
    act(() => { vi.advanceTimersByTime(10); });
    const correct = vi.spyOn(flagFx, 'correct').mockImplementation(() => {});
    const wrong = vi.spyOn(flagFx, 'wrong').mockImplementation(() => {});
    socket.receive('fq:reveal', { ...reveal(0, 'full', 1), at: serverNow() });
    expect(page.current).toMatchObject({ streak: 1, myResults: ['full'] });
    expect(correct).toHaveBeenCalledWith(1);
    socket.receive('fq:question', { ...question(1), at: serverNow() });
    socket.receive('fq:reveal', { ...reveal(1, 'wrong'), at: serverNow() - 4_000 });
    expect(page.current).toMatchObject({ streak: 0, myResults: ['full', 'wrong'] });
    expect(wrong).not.toHaveBeenCalled();
  });

  it('a break in the connection does not lose the answer', () => {
    const { result: page } = inQuestion();
    act(() => page.current.answer(1));
    socket.receive('disconnect');
    expect(page.current.connected).toBe(false);
    const joins = () => socket.sent.filter(m => m.event === 'fq:join').length;
    const before = joins();
    socket.receive('connect');
    expect([page.current.connected, joins()]).toEqual([true, before + 1]);
    socket.receive('fq:state', { ...state, phase: 'question', question: question(0), myAnswered: true });
    expect(page.current.myAnswer).toEqual({ index: 0, value: 1 });
    // After a page reload only the fact that there is an answer is known
    socket.receive('fq:state', { ...state, phase: 'question', question: question(4), myAnswered: true });
    expect(page.current.myAnswer).toEqual({ index: 4, value: '' });
    socket.receive('fq:state', { ...state, phase: 'question', question: question(5), myAnswered: false });
    expect(page.current.myAnswer).toBeNull();
  });

  it('a new game starts from an empty table', () => {
    const { result: page } = inQuestion();
    socket.receive('fq:reveal', reveal(0, 'full', 3));
    socket.receive('fq:over', over);
    expect(page.current).toMatchObject({ over, question: null, reveal: null });
    act(() => page.current.replay());
    expect(socket.sent.at(-1)).toEqual({ event: 'fq:start', payload: {} });
    socket.receive('fq:starting', { inMs: 3000, hintsLeft: 5 });
    expect(page.current).toMatchObject({ over: null, streak: 0, myResults: [], hintsLeft: 5, startingAt: Date.now() + 3000 });
  });

  it('a solo game remembers its settings, and changing the level brings the defaults of the level', () => {
    const solo = { ...state, solo: true, players: [player(1, 'Ville')], settings: { level: 'expert', count: 20 } };
    const first = setup(solo);
    expect(socket.sent.some(m => m.event === 'fq:settings')).toBe(false);
    act(() => first.result.current.changeSettings({ level: 'expert', count: 20 } as never));
    expect(socket.sent.at(-1)).toEqual({ event: 'fq:settings', payload: { settings: { level: 'expert' } } });
    act(() => first.result.current.start());
    first.unmount();

    socket = Object.assign(new FakeSocket(), { disconnect: vi.fn() });
    made.socket = socket;
    setup({ ...solo, settings });
    expect(socket.sent.filter(m => m.event === 'fq:settings')).toEqual([{ event: 'fq:settings', payload: { settings: { level: 'expert', count: 20 } } }]);
  });

  it('practice starts by itself, once', () => {
    const practice = { ...state, solo: true, practice: 3 };
    setup(practice);
    socket.receive('fq:room', { ...practice });
    expect(socket.sent.filter(m => m.event === 'fq:start')).toHaveLength(1);
  });
});
