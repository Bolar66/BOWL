import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableEvent } from '../../src/components/shuffleboard/types';
import { useShuffleboardRoom } from '../../src/hooks/useShuffleboardRoom';
import type { Shot } from '../../../shared/shuffleboard';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ socket: null as unknown, auth: { token: 't', logout: () => {} } }));
vi.mock('socket.io-client', () => ({ io: () => made.socket }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));

const player = (userId: number, username: string) => ({ userId, username, connected: true });
const room = { roomCode: 'ABCD', hostId: 1, solo: false, phase: 'playing', settings: { target: 15, level: 'fair' }, teams: [1, 2], players: [player(1, 'Ville'), player(2, 'Aino')], paused: null };
const table = { index: 4, round: 1, first: 0, team: 0, stones: [], score: [0, 0] };
const turn = { index: 4, timeMs: 30_000, remainingMs: 12_000 };
const snapshot = { ...room, chat: [], table, turn, over: null };
const shot = [0, 1900, 0, 9000, 0] as unknown as Shot;
const thrown = (index: number) => ({ index, team: 0, shot, byOtto: false, stones: [], round: null, next: { ...table, index: index + 1, team: 1 } });

describe('useShuffleboardRoom', () => {
  let socket: FakeSocket;
  let heard: string[];
  beforeEach(() => {
    vi.useFakeTimers();
    socket = new FakeSocket();
    made.socket = socket;
    heard = [];
  });
  afterEach(() => { vi.useRealTimers(); });

  function setup(state: object = snapshot) {
    const { result } = renderHook(() => useShuffleboardRoom('ABCD'));
    act(() => { result.current.subscribe((event: TableEvent) => heard.push(event.type)); });
    socket.receive('connect');
    socket.receive('sb:state', state);
    return result;
  }
  const throws = () => socket.sent.filter(m => m.event === 'sb:throw').map(m => m.payload);

  it('joins the room and shows how much of the turn is left', () => {
    const result = setup();
    expect(socket.sent).toContainEqual({ event: 'sb:join', payload: { roomCode: 'ABCD' } });
    expect(result.current.view?.room.roomCode).toBe('ABCD');
    expect(result.current.view?.turn?.endsAt).toBeCloseTo(performance.now() + 12_000, -1);
    expect(heard).toEqual(['sync']);
  });

  it('tells the table about the start, every throw and the end, one by one', () => {
    const result = setup({ ...snapshot, phase: 'lobby', turn: null });
    socket.receive('sb:room', room);
    socket.receive('sb:started', { table: { ...table, index: 0 } });
    socket.receive('sb:thrown', thrown(0));
    expect(result.current.view?.table).toMatchObject({ index: 1, team: 1 });
    socket.receive('sb:over', { winner: 0, score: [15, 3], rounds: 5, tally: [] });
    expect(result.current.view?.over?.score).toEqual([15, 3]);
    socket.receive('sb:room', { ...room, phase: 'lobby' });
    expect(heard).toEqual(['sync', 'started', 'thrown', 'over', 'lobby']);
    expect(result.current.view?.over).toBeNull();
  });

  it('sends the own throw again when the connection broke on the way, without starting the table again', () => {
    const result = setup();
    act(() => result.current.throwWeight(4, shot));
    socket.receive('disconnect');
    socket.receive('connect');
    socket.receive('sb:state', snapshot);
    expect(throws()).toEqual([{ index: 4, shot }, { index: 4, shot }]);
    expect(heard).toEqual(['sync']);
  });

  it('sends the own throw again after a pause that came at the same moment', () => {
    const result = setup();
    act(() => result.current.throwWeight(4, shot));
    socket.receive('sb:resumed', { turn });
    expect(throws()).toHaveLength(2);
    socket.receive('sb:thrown', thrown(4));
    socket.receive('sb:resumed', { turn: { ...turn, index: 5 } });
    expect(throws()).toHaveLength(2);
  });

  it('goes on from where it was after a short break, and starts again if something was missed', () => {
    setup();
    socket.receive('sb:state', snapshot);
    expect(heard).toEqual(['sync']);
    socket.receive('sb:state', { ...snapshot, table: { ...table, index: 6 } });
    expect(heard).toEqual(['sync', 'sync']);
  });
});
