import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepSteady, type SteadyConnection } from '../../src/hooks/steadyConnection';
import { reportFault } from '../../src/monitoring/faults';
import { FakeSocket } from './fakeSocket';

vi.mock('../../src/monitoring/faults', () => ({ reportFault: vi.fn() }));

const hide = (hidden: boolean) => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  document.dispatchEvent(new Event('visibilitychange'));
};
const serverNow = () => performance.now() + 50_000;

describe('keepSteady', () => {
  let socket: FakeSocket;
  let silent: boolean;
  let steady: SteadyConnection;
  const comeBack = vi.fn();
  function start() {
    steady = keepSteady(socket, (silence, answer) => {
      if (silent) setTimeout(() => answer(new Error('operation has timed out'), 0), silence);
      else setTimeout(() => answer(null, serverNow() - 20), 40);
    }, comeBack);
    vi.advanceTimersByTime(100);
  }
  beforeEach(() => { vi.useFakeTimers(); socket = new FakeSocket(); silent = false; hide(false); vi.clearAllMocks(); });
  afterEach(() => { steady.stop(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it('knows how old a message is, although the clocks differ', () => {
    start();
    expect(steady.ageOf({ at: serverNow() - 3000 })).toBeCloseTo(3000, 0);
    // Not from the future, and a message without a time is new
    expect(steady.ageOf({ at: serverNow() + 500 })).toBe(0);
    expect(steady.ageOf({})).toBe(0);
    expect(steady.sentAt({})).toBeNull();
  });

  it('makes a silent connection again', () => {
    start();
    vi.advanceTimersByTime(60_000);
    expect(socket.io.engine.close).not.toHaveBeenCalled();
    silent = true;
    vi.advanceTimersByTime(12_000);
    expect(socket.io.engine.close).toHaveBeenCalled();
    expect(reportFault).toHaveBeenCalledWith('silent');
  });

  it('also when it has been silent from the start', () => {
    silent = true;
    start();
    vi.advanceTimersByTime(6_000);
    expect(socket.io.engine.close).toHaveBeenCalled();
  });

  it('notices sooner that the connection died while the page slept', () => {
    start();
    hide(true);
    vi.advanceTimersByTime(20_000);
    silent = true;
    hide(false);
    vi.advanceTimersByTime(2_900);
    expect(socket.io.engine.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(socket.io.engine.close).toHaveBeenCalled();
  });

  it('makes the connection again when the answer to the login was lost', () => {
    socket.connected = false;
    start();
    vi.advanceTimersByTime(5_000);
    expect(socket.io.engine.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5_000);
    expect(socket.io.engine.close).toHaveBeenCalledOnce();
  });

  it('leaves alone an attempt that is still being made, and a connection that the server refused', () => {
    socket.connected = false;
    socket.io.engine.readyState = 'opening';
    start();
    vi.advanceTimersByTime(60_000);
    socket.io.engine.readyState = 'open';
    socket.active = false;
    vi.advanceTimersByTime(60_000);
    expect(socket.io.engine.close).not.toHaveBeenCalled();
  });

  it('a page that slept in the background asks for the present state and is not a dead connection', () => {
    start();
    hide(true);
    vi.advanceTimersByTime(500);
    hide(false);
    expect(comeBack).not.toHaveBeenCalled();
    silent = true;
    vi.advanceTimersByTime(5_000);
    hide(true);
    vi.advanceTimersByTime(30_000);
    silent = false;
    hide(false);
    expect(comeBack).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    expect(socket.io.engine.close).not.toHaveBeenCalled();
  });

  it('leaves nothing behind', () => {
    start();
    steady.stop();
    expect(socket.listenerCount()).toBe(0);
    hide(true);
    vi.advanceTimersByTime(5_000);
    hide(false);
    expect(comeBack).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
