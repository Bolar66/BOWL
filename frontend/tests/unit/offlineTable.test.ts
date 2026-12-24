import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableEvent } from '../../src/components/shuffleboard/types';
import { useShuffleboardRoom } from '../../src/hooks/useShuffleboardRoom';
import { speedFor, throwOf, TABLE, type ShuffleboardResult, type Thrown } from '../../../shared/shuffleboard';

const made = vi.hoisted(() => ({ io: vi.fn(), auth: { token: 't', user: { id: 7, username: 'Ville' }, logout: () => {} } }));
vi.mock('socket.io-client', () => ({ io: made.io }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => made.auth }));

// A good throw along the middle, and one that never gets to the other end
const long = throwOf(0, 5, 0, speedFor(TABLE.end - 1 - 5), 0);
const weak = throwOf(0, 5, 0, 1, 0);
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('shuffleboard without a connection', () => {
  let events: TableEvent[];
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(Math, 'random').mockReturnValue(0.3); events = []; });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  async function sitDown() {
    const { result } = renderHook(() => useShuffleboardRoom('offline'));
    await settle();
    act(() => { result.current.subscribe(event => events.push(event)); });
    return result;
  }
  const send = async (result: Awaited<ReturnType<typeof sitDown>>, event: string, data: object = {}) => {
    act(() => { (result.current.socket as unknown as { emit: (event: string, data: object) => void }).emit(event, data); });
    await settle(500);
  };
  const throws = () => events.flatMap(e => (e.type === 'thrown' ? [e.thrown] : [])) as Thrown[];

  it('opens a room for one, and nothing is asked from the server', async () => {
    const result = await sitDown();
    expect(made.io).not.toHaveBeenCalled();
    expect(result.current.view?.room).toMatchObject({ roomCode: 'offline', solo: true, hostId: 7, phase: 'lobby', teams: [7, null], players: [{ username: 'Ville', connected: true }] });
    await send(result, 'sb:settings', { settings: { target: 15 } });
    expect(result.current.view?.room.settings).toEqual({ target: 15, level: 'easy' });
    await send(result, 'sb:settings', { settings: { target: 7 } });
  });

  it('plays a whole game: Otto answers every throw, and the end tells the result', async () => {
    const result = await sitDown();
    await send(result, 'sb:start');
    expect(result.current.view?.table).toMatchObject({ round: 1, team: 0, stones: [] });
    let over: ShuffleboardResult | null = null;
    for (let i = 0; i < 200 && !over; i++) {
      const { table } = result.current.view!;
      expect(table.team).toBe(0);
      act(() => { result.current.throwWeight(table.index, long); });
      await settle(500);
      over = result.current.view!.over;
    }
    expect(over).not.toBeNull();
    expect(Math.max(...over!.score)).toBeGreaterThanOrEqual(7);
    expect(over!.winner).toBe(over!.score[0] > over!.score[1] ? 0 : 1);
    expect(result.current.view?.room.phase).toBe('over');
    // The throws come one after another, from both sides, and Otto threw only its own
    const all = throws();
    all.forEach((t, i) => { expect(t.index).toBe(all[0]!.index + i); expect(t.byOtto).toBe(t.team === 1); });
    expect(all.length % 8).toBe(0);
    // A new game goes on with the numbers
    await send(result, 'sb:start');
    expect(result.current.view?.over).toBeNull();
    expect(result.current.view!.table.index).toBeGreaterThan(all.at(-1)!.index);
  });

  it('a pause stops Otto too, and a throw during it does not count', async () => {
    const result = await sitDown();
    await send(result, 'sb:start');
    const { index } = result.current.view!.table;
    // Otto has to think in many pieces
    let now = performance.now();
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 10));
    act(() => {
      result.current.throwWeight(index, weak);
      (result.current.socket as unknown as { emit: (event: string) => void }).emit('sb:pause');
    });
    await settle(2_000);
    expect(result.current.view?.room.paused).toMatchObject({ byName: 'Ville', ready: [] });
    expect(throws()).toHaveLength(1);
    // Nothing can be thrown while the table stands still
    act(() => { result.current.throwWeight(index + 1, weak); });
    await settle(500);
    expect(throws()).toHaveLength(1);
    await send(result, 'sb:ready', { ready: true });
    expect(result.current.view?.room.paused).toBeNull();
    expect(throws().map(t => t.byOtto)).toEqual([false, true]);
  });
});
